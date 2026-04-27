const Response = require('../utils/response');
const { logger } = require('./requestLogger');

/**
 * 请求频率限制中间件
 * 防止滥用API，保护系统安全
 */

// 存储请求计数
const rateLimitCache = new Map();

// 默认配置
const DEFAULT_CONFIG = {
  windowMs: 60 * 1000,        // 1分钟窗口
  maxRequests: 60,             // 最大请求数
  message: '请求过于频繁，请稍后再试',
  keyGenerator: (req) => {
    // 默认使用用户ID，如果没有则使用IP
    return req.userId || req.ip || req.connection.remoteAddress || 'unknown';
  },
  skipSuccessfulRequests: false, // 是否跳过成功请求
  skipFailedRequests: false,     // 是否跳过失败请求
  standardHeaders: true,         // 是否返回标准的RateLimit headers
  legacyHeaders: false           // 是否返回旧版X-RateLimit headers
};

// 清理过期缓存的定时器
const CLEANUP_INTERVAL = 60 * 1000; // 1分钟清理一次

/**
 * 清理过期的频率限制缓存
 */
const cleanupExpiredEntries = () => {
  const now = Date.now();
  let cleanedCount = 0;
  
  for (const [key, entry] of rateLimitCache.entries()) {
    // 检查所有窗口是否都过期
    const activeWindows = entry.windows.filter(w => now - w.startTime < w.windowMs);
    
    if (activeWindows.length === 0) {
      rateLimitCache.delete(key);
      cleanedCount++;
    } else {
      // 更新为只保留活跃的窗口
      entry.windows = activeWindows;
    }
  }
  
  if (cleanedCount > 0) {
    logger.debug(`清理了 ${cleanedCount} 个过期的频率限制缓存`);
  }
};

// 启动清理定时器
setInterval(cleanupExpiredEntries, CLEANUP_INTERVAL);

/**
 * 获取或创建一个频率限制条目
 * @param {string} key - 缓存键
 * @param {Object} config - 配置
 * @returns {Object} 频率限制条目
 */
const getOrCreateEntry = (key, config) => {
  let entry = rateLimitCache.get(key);
  
  if (!entry) {
    entry = {
      key,
      windows: [],
      createdAt: Date.now()
    };
    rateLimitCache.set(key, entry);
  }
  
  // 清理过期的窗口
  const now = Date.now();
  entry.windows = entry.windows.filter(w => now - w.startTime < w.windowMs);
  
  return entry;
};

/**
 * 频率限制中间件
 * @param {Object} options - 配置选项
 * @param {number} options.windowMs - 时间窗口（毫秒）
 * @param {number} options.maxRequests - 最大请求数
 * @param {string} options.message - 超过限制时的错误消息
 * @param {Function} options.keyGenerator - 生成缓存键的函数
 * @param {boolean} options.skipSuccessfulRequests - 是否跳过成功请求
 * @param {boolean} options.skipFailedRequests - 是否跳过失败请求
 * @param {boolean} options.standardHeaders - 是否返回标准headers
 * @param {boolean} options.legacyHeaders - 是否返回旧版headers
 * @returns {Function} Express中间件
 */
const rateLimit = (options = {}) => {
  const config = { ...DEFAULT_CONFIG, ...options };
  
  return (req, res, next) => {
    const key = config.keyGenerator(req);
    const entry = getOrCreateEntry(key, config);
    
    const now = Date.now();
    
    // 查找或创建当前窗口
    let currentWindow = entry.windows.find(w => 
      w.startTime <= now && now - w.startTime < w.windowMs
    );
    
    if (!currentWindow) {
      currentWindow = {
        startTime: now,
        windowMs: config.windowMs,
        requestCount: 0,
        firstRequestTime: now
      };
      entry.windows.push(currentWindow);
    }
    
    // 记录第一个请求的时间
    if (currentWindow.requestCount === 0) {
      currentWindow.firstRequestTime = now;
    }
    
    // 检查是否超过限制
    if (currentWindow.requestCount >= config.maxRequests) {
      const resetTime = currentWindow.startTime + currentWindow.windowMs;
      const retryAfter = Math.ceil((resetTime - now) / 1000);
      
      logger.warn('频率限制触发:', {
        key,
        method: req.method,
        url: req.originalUrl,
        requestCount: currentWindow.requestCount,
        maxRequests: config.maxRequests,
        windowMs: config.windowMs,
        retryAfter: `${retryAfter}秒`
      });
      
      // 设置响应头
      if (config.standardHeaders) {
        res.setHeader('RateLimit-Limit', config.maxRequests);
        res.setHeader('RateLimit-Remaining', 0);
        res.setHeader('RateLimit-Reset', Math.ceil(resetTime / 1000));
      }
      
      if (config.legacyHeaders) {
        res.setHeader('X-RateLimit-Limit', config.maxRequests);
        res.setHeader('X-RateLimit-Remaining', 0);
        res.setHeader('X-RateLimit-Reset', Math.ceil(resetTime / 1000));
      }
      
      res.setHeader('Retry-After', retryAfter);
      
      return res.status(429).json(Response.error(
        `${config.message}，请在 ${retryAfter} 秒后重试`,
        429,
        {
          limit: config.maxRequests,
          remaining: 0,
          reset: Math.ceil(resetTime / 1000),
          retryAfter,
          window: `${config.windowMs / 1000}秒`,
          suggestion: '请降低请求频率，或者检查是否有循环请求的问题'
        }
      ));
    }
    
    // 增加请求计数
    currentWindow.requestCount++;
    
    // 设置响应头
    const remaining = config.maxRequests - currentWindow.requestCount;
    const resetTime = currentWindow.startTime + currentWindow.windowMs;
    
    if (config.standardHeaders) {
      res.setHeader('RateLimit-Limit', config.maxRequests);
      res.setHeader('RateLimit-Remaining', Math.max(0, remaining));
      res.setHeader('RateLimit-Reset', Math.ceil(resetTime / 1000));
    }
    
    if (config.legacyHeaders) {
      res.setHeader('X-RateLimit-Limit', config.maxRequests);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, remaining));
      res.setHeader('X-RateLimit-Reset', Math.ceil(resetTime / 1000));
    }
    
    // 在响应结束后，根据配置决定是否计数
    if (config.skipSuccessfulRequests || config.skipFailedRequests) {
      res.on('finish', () => {
        const isSuccessful = res.statusCode >= 200 && res.statusCode < 400;
        
        if (
          (config.skipSuccessfulRequests && isSuccessful) ||
          (config.skipFailedRequests && !isSuccessful)
        ) {
          // 回退计数
          currentWindow.requestCount = Math.max(0, currentWindow.requestCount - 1);
        }
      });
    }
    
    next();
  };
};

/**
 * 便捷配置：严格的频率限制
 */
const rateLimitStrict = rateLimit({
  windowMs: 60 * 1000,    // 1分钟
  maxRequests: 30,          // 30次请求
  message: '您的操作过于频繁'
});

/**
 * 便捷配置：中等的频率限制
 */
const rateLimitMedium = rateLimit({
  windowMs: 60 * 1000,    // 1分钟
  maxRequests: 60,          // 60次请求
  message: '请求频率过高'
});

/**
 * 便捷配置：宽松的频率限制
 */
const rateLimitLenient = rateLimit({
  windowMs: 60 * 1000,    // 1分钟
  maxRequests: 120,         // 120次请求
  message: '请求过于频繁'
});

/**
 * 便捷配置：针对发布评论的严格限制
 */
const rateLimitCommentCreate = rateLimit({
  windowMs: 60 * 1000,    // 1分钟
  maxRequests: 5,           // 5次评论
  message: '发布评论过于频繁',
  keyGenerator: (req) => {
    // 针对发布评论，使用userId+articleId作为键
    const articleId = req.body?.articleId || 'unknown';
    return `${req.userId || 'unknown'}:${articleId}`;
  }
});

/**
 * 获取频率限制统计
 * @param {string} key - 缓存键
 * @returns {Object|null} 统计信息
 */
const getRateLimitStats = (key) => {
  const entry = rateLimitCache.get(key);
  
  if (!entry) {
    return null;
  }
  
  return {
    key,
    windows: entry.windows.map(w => ({
      startTime: new Date(w.startTime).toISOString(),
      windowMs: w.windowMs,
      requestCount: w.requestCount,
      remainingTime: Math.max(0, w.windowMs - (Date.now() - w.startTime))
    })),
    totalRequests: entry.windows.reduce((sum, w) => sum + w.requestCount, 0)
  };
};

/**
 * 手动重置频率限制
 * @param {string} key - 缓存键
 */
const resetRateLimit = (key) => {
  rateLimitCache.delete(key);
};

/**
 * 获取所有缓存键
 * @returns {Array} 缓存键数组
 */
const getAllRateLimitKeys = () => {
  return Array.from(rateLimitCache.keys());
};

module.exports = {
  rateLimit,
  rateLimitStrict,
  rateLimitMedium,
  rateLimitLenient,
  rateLimitCommentCreate,
  getRateLimitStats,
  resetRateLimit,
  getAllRateLimitKeys
};
