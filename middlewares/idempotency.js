const Response = require('../utils/response');
const { logger } = require('./requestLogger');

/**
 * 幂等键中间件
 * 确保同一操作不会被重复执行
 * 客户端需要在请求头中携带 Idempotency-Key
 */

// 存储幂等键和响应
const idempotencyCache = new Map();

// 默认配置
const DEFAULT_CONFIG = {
  required: false,           // 是否必须提供幂等键
  ttl: 24 * 60 * 60 * 1000, // 24小时过期
  maxKeys: 10000,            // 最大缓存数量
  headerName: 'Idempotency-Key'
};

// 全局配置
let globalConfig = { ...DEFAULT_CONFIG };

// 清理过期缓存的定时器
const CLEANUP_INTERVAL = 5 * 60 * 1000; // 5分钟清理一次

/**
 * 验证幂等键格式
 * @param {string} key - 幂等键
 * @returns {boolean} 是否有效
 */
const isValidIdempotencyKey = (key) => {
  if (!key || typeof key !== 'string') {
    return false;
  }
  
  // 支持UUID格式或自定义格式（至少8个字符）
  const trimmedKey = key.trim();
  
  if (trimmedKey.length < 8 || trimmedKey.length > 100) {
    return false;
  }
  
  // 检查是否包含非法字符
  const invalidChars = /[^\w\-]/;
  if (invalidChars.test(trimmedKey)) {
    return false;
  }
  
  return true;
};

/**
 * 生成缓存键
 * @param {string} idempotencyKey - 幂等键
 * @param {string} [userId] - 用户ID
 * @returns {string} 缓存键
 */
const generateCacheKey = (idempotencyKey, userId) => {
  const baseKey = idempotencyKey.trim().toLowerCase();
  return userId ? `${userId}:${baseKey}` : baseKey;
};

/**
 * 清理过期的幂等键
 */
const cleanupExpiredKeys = () => {
  const now = Date.now();
  let cleanedCount = 0;
  
  for (const [key, value] of idempotencyCache.entries()) {
    if (now - value.createdAt > value.ttl) {
      idempotencyCache.delete(key);
      cleanedCount++;
    }
  }
  
  if (cleanedCount > 0) {
    logger.debug(`清理了 ${cleanedCount} 个过期的幂等键`);
  }
  
  // 检查是否超过最大数量
  if (idempotencyCache.size > globalConfig.maxKeys) {
    // 删除最早的条目，保留70%的容量
    const targetSize = Math.floor(globalConfig.maxKeys * 0.7);
    const entriesToDelete = idempotencyCache.size - targetSize;
    
    const sortedEntries = Array.from(idempotencyCache.entries())
      .sort((a, b) => a[1].createdAt - b[1].createdAt)
      .slice(0, entriesToDelete);
    
    for (const [key] of sortedEntries) {
      idempotencyCache.delete(key);
    }
    
    logger.warn(`幂等键缓存超过上限，已删除 ${entriesToDelete} 个最早的条目`);
  }
};

// 启动清理定时器
setInterval(cleanupExpiredKeys, CLEANUP_INTERVAL);

/**
 * 幂等键中间件
 * @param {Object} options - 配置选项
 * @param {boolean} options.required - 是否必须提供幂等键
 * @param {number} options.ttl - 过期时间（毫秒）
 * @param {string} options.headerName - 请求头名称
 * @returns {Function} Express中间件
 */
const idempotencyKey = (options = {}) => {
  const config = { ...globalConfig, ...options };
  
  return (req, res, next) => {
    // 只对写操作进行幂等性检查
    const writeMethods = ['POST', 'PUT', 'DELETE', 'PATCH'];
    if (!writeMethods.includes(req.method.toUpperCase())) {
      return next();
    }
    
    const idempotencyKey = req.headers[config.headerName.toLowerCase()];
    
    // 如果不是必须的，且没有提供幂等键，则跳过
    if (!config.required && !idempotencyKey) {
      return next();
    }
    
    // 如果是必须的，但没有提供幂等键
    if (config.required && !idempotencyKey) {
      logger.warn('缺少必需的幂等键:', {
        method: req.method,
        url: req.originalUrl,
        userId: req.userId
      });
      
      return res.status(400).json(Response.badRequest(
        '缺少必需的请求头',
        {
          field: config.headerName,
          message: `请在请求头中提供 ${config.headerName}`,
          suggestion: '生成一个唯一的键（如UUID），放在请求头中，确保相同的操作不会重复执行'
        }
      ));
    }
    
    // 验证幂等键格式
    if (!isValidIdempotencyKey(idempotencyKey)) {
      logger.warn('无效的幂等键格式:', {
        key: idempotencyKey.substring(0, 20) + '...',
        method: req.method,
        url: req.originalUrl
      });
      
      return res.status(400).json(Response.badRequest(
        '幂等键格式无效',
        {
          field: config.headerName,
          message: '幂等键必须是8-100个字符，只能包含字母、数字、下划线和连字符',
          suggestion: '建议使用UUID格式，如：550e8400-e29b-41d4-a716-446655440000'
        }
      ));
    }
    
    // 生成缓存键（包含用户ID以防止不同用户使用相同的键）
    const cacheKey = generateCacheKey(idempotencyKey, req.userId);
    
    // 检查是否已经处理过
    const cached = idempotencyCache.get(cacheKey);
    
    if (cached) {
      const timeSinceCreated = Date.now() - cached.createdAt;
      
      // 检查是否过期
      if (timeSinceCreated < cached.ttl) {
        logger.info('使用缓存的幂等响应:', {
          key: idempotencyKey.substring(0, 16) + '...',
          method: req.method,
          url: req.originalUrl,
          userId: req.userId,
          age: `${Math.floor(timeSinceCreated / 1000)}秒`
        });
        
        // 返回缓存的响应
        // 如果有响应体，直接返回
        if (cached.response) {
          return res.status(cached.statusCode).json(cached.response);
        }
        
        // 如果是正在处理中，返回425
        if (cached.processing) {
          return res.status(425).json(Response.error(
            '请求正在处理中，请稍后再试',
            425,
            {
              suggestion: '相同的请求正在处理中，请等待几秒钟后再查看结果'
            }
          ));
        }
      } else {
        // 已过期，删除缓存
        idempotencyCache.delete(cacheKey);
      }
    }
    
    // 标记为正在处理
    idempotencyCache.set(cacheKey, {
      processing: true,
      createdAt: Date.now(),
      ttl: config.ttl,
      method: req.method,
      url: req.originalUrl,
      userId: req.userId
    });
    
    // 重写 res.json 方法来缓存响应
    const originalJson = res.json.bind(res);
    
    res.json = (data) => {
      // 缓存响应（只缓存成功响应和客户端错误响应）
      // 不缓存服务器错误，以便用户可以重试
      if (res.statusCode < 500) {
        idempotencyCache.set(cacheKey, {
          processing: false,
          createdAt: Date.now(),
          ttl: config.ttl,
          method: req.method,
          url: req.originalUrl,
          userId: req.userId,
          statusCode: res.statusCode,
          response: data
        });
        
        logger.debug('已缓存幂等响应:', {
          key: idempotencyKey.substring(0, 16) + '...',
          statusCode: res.statusCode
        });
      } else {
        // 服务器错误，删除缓存，允许用户重试
        idempotencyCache.delete(cacheKey);
        logger.debug('服务器错误，未缓存幂等响应:', {
          key: idempotencyKey.substring(0, 16) + '...',
          statusCode: res.statusCode
        });
      }
      
      return originalJson(data);
    };
    
    // 处理请求完成或错误时的清理
    res.on('finish', () => {
      // 响应已发送，缓存已在 res.json 中处理
    });
    
    res.on('close', () => {
      // 如果连接关闭但响应未完成，标记为失败
      const cached = idempotencyCache.get(cacheKey);
      if (cached && cached.processing) {
        idempotencyCache.delete(cacheKey);
        logger.warn('连接关闭，删除正在处理的幂等键:', {
          key: idempotencyKey.substring(0, 16) + '...'
        });
      }
    });
    
    next();
  };
};

/**
 * 便捷配置：强制使用幂等键
 */
const idempotencyKeyRequired = idempotencyKey({
  required: true,
  ttl: 24 * 60 * 60 * 1000 // 24小时
});

/**
 * 便捷配置：可选使用幂等键
 */
const idempotencyKeyOptional = idempotencyKey({
  required: false,
  ttl: 24 * 60 * 60 * 1000 // 24小时
});

/**
 * 手动清除幂等键
 * @param {string} idempotencyKey - 幂等键
 * @param {string} [userId] - 用户ID
 */
const clearIdempotencyKey = (idempotencyKey, userId) => {
  const cacheKey = generateCacheKey(idempotencyKey, userId);
  idempotencyCache.delete(cacheKey);
};

/**
 * 获取幂等键缓存统计
 * @returns {Object} 统计信息
 */
const getIdempotencyStats = () => {
  return {
    totalKeys: idempotencyCache.size,
    maxKeys: globalConfig.maxKeys,
    utilization: `${Math.round((idempotencyCache.size / globalConfig.maxKeys) * 100)}%`
  };
};

/**
 * 配置全局默认值
 * @param {Object} config - 配置对象
 */
const configureIdempotency = (config) => {
  globalConfig = { ...globalConfig, ...config };
};

module.exports = {
  idempotencyKey,
  idempotencyKeyRequired,
  idempotencyKeyOptional,
  isValidIdempotencyKey,
  generateCacheKey,
  clearIdempotencyKey,
  getIdempotencyStats,
  configureIdempotency
};
