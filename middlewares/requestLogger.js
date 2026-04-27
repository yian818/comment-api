const winston = require('winston');
const path = require('path');
const fs = require('fs');

// 确保日志目录存在
const logsDir = path.join(__dirname, '..', 'logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

// 定义日志格式
const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.json()
);

// 控制台输出格式
const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    let logMessage = `${timestamp} [${level}]: ${message}`;
    if (Object.keys(meta).length > 0 && meta.stack === undefined) {
      logMessage += ` ${JSON.stringify(meta)}`;
    }
    if (meta.stack) {
      logMessage += `\n${meta.stack}`;
    }
    return logMessage;
  })
);

// 创建日志记录器
const logger = winston.createLogger({
  level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  format: logFormat,
  defaultMeta: { 
    service: 'comment-api',
    pid: process.pid
  },
  transports: [
    // 错误日志单独存储 - 按日期轮转（简单实现）
    new winston.transports.File({ 
      filename: path.join(logsDir, 'error.log'), 
      level: 'error',
      maxsize: 10485760, // 10MB
      maxFiles: 5,
      tailable: true
    }),
    // 所有日志
    new winston.transports.File({ 
      filename: path.join(logsDir, 'combined.log'),
      maxsize: 10485760, // 10MB
      maxFiles: 10,
      tailable: true
    })
  ],
  exceptionHandlers: [
    new winston.transports.File({ 
      filename: path.join(logsDir, 'exceptions.log'),
      maxsize: 10485760,
      maxFiles: 5
    })
  ],
  rejectionHandlers: [
    new winston.transports.File({ 
      filename: path.join(logsDir, 'rejections.log'),
      maxsize: 10485760,
      maxFiles: 5
    })
  ],
  exitOnError: false // 不要在未捕获异常时退出
});

// 开发环境同时输出到控制台
if (process.env.NODE_ENV !== 'production') {
  logger.add(new winston.transports.Console({
    format: consoleFormat,
    level: 'debug'
  }));
  
  // 添加异常处理器到控制台
  logger.exceptions.handle(
    new winston.transports.Console({
      format: consoleFormat
    })
  );
  
  // 添加rejection处理器到控制台
  logger.rejections.handle(
    new winston.transports.Console({
      format: consoleFormat
    })
  );
}

/**
 * 提取请求信息
 * @param {Object} req - Express请求对象
 * @returns {Object} 标准化的请求信息
 */
const extractRequestInfo = (req) => {
  return {
    method: req.method,
    url: req.originalUrl,
    path: req.path,
    query: req.query,
    ip: req.ip || req.connection.remoteAddress || req.socket.remoteAddress,
    userAgent: req.get('User-Agent'),
    referer: req.get('Referer'),
    host: req.get('Host'),
    contentLength: req.get('Content-Length'),
    contentType: req.get('Content-Type'),
    userId: req.userId || req.headers['x-user-id'],
    timestamp: new Date().toISOString()
  };
};

/**
 * 提取响应信息
 * @param {Object} res - Express响应对象
 * @param {number} duration - 请求耗时(ms)
 * @returns {Object} 标准化的响应信息
 */
const extractResponseInfo = (res, duration) => {
  return {
    statusCode: res.statusCode,
    statusMessage: res.statusMessage,
    duration: `${duration}ms`,
    durationMs: duration,
    contentLength: res.get('Content-Length'),
    timestamp: new Date().toISOString()
  };
};

/**
 * 请求日志中间件
 * 记录请求的详细信息和响应时间
 */
const requestLogger = (req, res, next) => {
  const start = Date.now();
  const requestInfo = extractRequestInfo(req);
  
  // 记录请求开始
  logger.debug(`请求开始: ${req.method} ${req.originalUrl}`, {
    ...requestInfo,
    event: 'request_start'
  });
  
  // 响应结束后记录
  res.on('finish', () => {
    const duration = Date.now() - start;
    const responseInfo = extractResponseInfo(res, duration);
    
    // 根据状态码选择日志级别
    const statusCode = res.statusCode;
    let logLevel = 'info';
    
    if (statusCode >= 400 && statusCode < 500) {
      logLevel = 'warn';
    } else if (statusCode >= 500) {
      logLevel = 'error';
    }
    
    const logMessage = `请求完成: ${req.method} ${req.originalUrl} ${statusCode} - ${duration}ms`;
    
    logger.log(logLevel, logMessage, {
      ...requestInfo,
      ...responseInfo,
      event: 'request_complete'
    });
  });
  
  // 响应关闭时记录（如客户端断开连接）
  res.on('close', () => {
    const duration = Date.now() - start;
    
    logger.warn(`请求被中断: ${req.method} ${req.originalUrl}`, {
      ...requestInfo,
      duration: `${duration}ms`,
      event: 'request_aborted'
    });
  });
  
  next();
};

/**
 * 便捷的日志方法
 */
const logInfo = (message, meta = {}) => {
  logger.info(message, meta);
};

const logWarn = (message, meta = {}) => {
  logger.warn(message, meta);
};

const logError = (message, error = null, meta = {}) => {
  const errorMeta = error ? {
    errorMessage: error.message,
    errorStack: process.env.NODE_ENV === 'development' ? error.stack : undefined
  } : {};
  
  logger.error(message, { ...meta, ...errorMeta });
};

const logDebug = (message, meta = {}) => {
  logger.debug(message, meta);
};

module.exports = {
  logger,
  requestLogger,
  extractRequestInfo,
  extractResponseInfo,
  logInfo,
  logWarn,
  logError,
  logDebug
};
