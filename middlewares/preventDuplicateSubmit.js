const crypto = require('crypto');
const Response = require('../utils/response');
const { logger } = require('./requestLogger');

/**
 * 防重复提交中间件
 * 基于请求内容哈希和时间窗口防止重复提交
 */

// 存储请求哈希和时间戳
const requestCache = new Map();

// 清理过期缓存的定时器
const CLEANUP_INTERVAL = 60000; // 1分钟清理一次

// 启动清理定时器
setInterval(() => {
  const now = Date.now();
  let cleanedCount = 0;
  
  for (const [key, value] of requestCache.entries()) {
    if (now - value.timestamp > value.windowMs) {
      requestCache.delete(key);
      cleanedCount++;
    }
  }
  
  if (cleanedCount > 0) {
    logger.debug(`清理了 ${cleanedCount} 个过期的防重复提交缓存`);
  }
}, CLEANUP_INTERVAL);

/**
 * 生成请求哈希
 * @param {Object} req - Express请求对象
 * @param {Object} options - 选项
 * @returns {string} 哈希值
 */
const generateRequestHash = (req, options = {}) => {
  const { 
    includeMethod = true, 
    includeUrl = true, 
    includeBody = true, 
    includeUserId = true,
    includeQuery = false
  } = options;
  
  const components = [];
  
  if (includeMethod) {
    components.push(req.method.toUpperCase());
  }
  
  if (includeUrl) {
    components.push(req.originalUrl || req.url);
  }
  
  if (includeUserId && req.userId) {
    components.push(req.userId);
  }
  
  if (includeBody && req.body) {
    // 对body进行排序，确保相同内容不同顺序也能生成相同哈希
    const sortedBody = sortObject(req.body);
    components.push(JSON.stringify(sortedBody));
  }
  
  if (includeQuery && req.query) {
    const sortedQuery = sortObject(req.query);
    components.push(JSON.stringify(sortedQuery));
  }
  
  const combined = components.join('|');
  
  return crypto
    .createHash('sha256')
    .update(combined)
    .digest('hex');
};

/**
 * 递归排序对象属性
 * @param {Object} obj - 输入对象
 * @returns {Object} 排序后的对象
 */
const sortObject = (obj) => {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  
  if (Array.isArray(obj)) {
    return obj.map(sortObject);
  }
  
  const sortedKeys = Object.keys(obj).sort();
  const result = {};
  
  for (const key of sortedKeys) {
    result[key] = sortObject(obj[key]);
  }
  
  return result;
};

/**
 * 防重复提交中间件
 * @param {Object} options - 配置选项
 * @param {number} options.windowMs - 时间窗口（毫秒），默认3000ms
 * @param {string} options.message - 重复提交时的错误消息
 * @param {boolean} options.includeMethod - 是否包含请求方法
 * @param {boolean} options.includeUrl - 是否包含URL
 * @param {boolean} options.includeBody - 是否包含请求体
 * @param {boolean} options.includeUserId - 是否包含用户ID
 * @param {boolean} options.includeQuery - 是否包含查询参数
 * @returns {Function} Express中间件
 */
const preventDuplicateSubmit = (options = {}) => {
  const {
    windowMs = 3000,
    message = '您的操作过于频繁，请稍后再试',
    includeMethod = true,
    includeUrl = true,
    includeBody = true,
    includeUserId = true,
    includeQuery = false
  } = options;
  
  return (req, res, next) => {
    // 只对写操作进行防重复提交检查
    const writeMethods = ['POST', 'PUT', 'DELETE', 'PATCH'];
    if (!writeMethods.includes(req.method.toUpperCase())) {
      return next();
    }
    
    const hashOptions = {
      includeMethod,
      includeUrl,
      includeBody,
      includeUserId,
      includeQuery
    };
    
    const requestHash = generateRequestHash(req, hashOptions);
    const now = Date.now();
    const cacheKey = `${req.method}:${requestHash}`;
    
    // 检查缓存
    const cached = requestCache.get(cacheKey);
    
    if (cached) {
      const timeSinceLastRequest = now - cached.timestamp;
      
      if (timeSinceLastRequest < windowMs) {
        const remainingTime = Math.ceil((windowMs - timeSinceLastRequest) / 1000);
        
        logger.warn('检测到重复提交:', {
          method: req.method,
          url: req.originalUrl,
          userId: req.userId,
          hash: requestHash.substring(0, 16) + '...',
          remainingTime: `${remainingTime}秒`
        });
        
        return res.status(429).json(Response.error(
          `${message}，还需等待 ${remainingTime} 秒`,
          429,
          {
            retryAfter: remainingTime,
            suggestion: '请不要频繁点击按钮，每次操作请间隔几秒'
          }
        ));
      }
    }
    
    // 缓存当前请求
    requestCache.set(cacheKey, {
      timestamp: now,
      windowMs,
      method: req.method,
      url: req.originalUrl,
      userId: req.userId
    });
    
    // 在响应结束后，如果是错误响应，可以考虑清除缓存
    // 这样如果第一次请求失败，用户可以立即重试
    res.on('finish', () => {
      if (res.statusCode >= 400 && res.statusCode !== 429) {
        // 对于4xx（除了429）和5xx错误，清除缓存，允许用户重试
        requestCache.delete(cacheKey);
        logger.debug('请求失败，已清除防重复提交缓存:', {
          statusCode: res.statusCode,
          hash: requestHash.substring(0, 16) + '...'
        });
      }
    });
    
    next();
  };
};

/**
 * 防重复提交的便捷配置
 */
const preventDuplicateSubmitFast = preventDuplicateSubmit({
  windowMs: 2000,
  message: '您点击得太快了'
});

const preventDuplicateSubmitMedium = preventDuplicateSubmit({
  windowMs: 5000,
  message: '您的操作过于频繁'
});

const preventDuplicateSubmitSlow = preventDuplicateSubmit({
  windowMs: 10000,
  message: '请不要频繁操作'
});

/**
 * 手动清除某个请求的缓存（用于测试或特殊场景）
 * @param {Object} req - Express请求对象
 */
const clearCache = (req) => {
  const hashOptions = {
    includeMethod: true,
    includeUrl: true,
    includeBody: true,
    includeUserId: true,
    includeQuery: false
  };
  
  const requestHash = generateRequestHash(req, hashOptions);
  const cacheKey = `${req.method}:${requestHash}`;
  
  requestCache.delete(cacheKey);
};

/**
 * 获取缓存统计信息
 * @returns {Object} 统计信息
 */
const getCacheStats = () => {
  return {
    totalEntries: requestCache.size,
    oldestEntry: requestCache.size > 0 ? Math.min(...Array.from(requestCache.values()).map(v => v.timestamp)) : null,
    newestEntry: requestCache.size > 0 ? Math.max(...Array.from(requestCache.values()).map(v => v.timestamp)) : null
  };
};

module.exports = {
  preventDuplicateSubmit,
  preventDuplicateSubmitFast,
  preventDuplicateSubmitMedium,
  preventDuplicateSubmitSlow,
  generateRequestHash,
  clearCache,
  getCacheStats
};
