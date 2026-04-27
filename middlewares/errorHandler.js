const Response = require('../utils/response');
const { logger } = require('../middlewares/requestLogger');

/**
 * 全局异常处理中间件
 * 处理各种类型的错误并返回统一的响应格式
 */
const errorHandler = (err, req, res, next) => {
  // 记录错误日志
  const errorContext = {
    method: req.method,
    url: req.originalUrl,
    path: req.path,
    ip: req.ip || req.connection.remoteAddress,
    userAgent: req.get('User-Agent'),
    userId: req.userId || req.headers['x-user-id'],
    error: err.message,
    stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
  };
  
  // 根据错误类型选择日志级别
  const statusCode = err.statusCode || 500;
  if (statusCode >= 500) {
    logger.error('服务器错误:', errorContext);
  } else if (statusCode >= 400) {
    logger.warn('客户端错误:', errorContext);
  } else {
    logger.error('请求处理异常:', errorContext);
  }

  // 1. 参数校验错误 (express-validator)
  if (err.name === 'ValidationError' || err.errors) {
    const errorMessage = err.message || '您的输入有问题，请检查后重试';
    const formattedErrors = err.errors ? err.errors.map(e => ({
      field: e.path || e.field,
      message: e.msg || e.message
    })) : null;
    
    return res.status(400).json(Response.badRequest(
      errorMessage,
      formattedErrors
    ));
  }

  // 2. 自定义应用错误
  if (err.isOperational) {
    return res.status(err.statusCode).json(Response.error(
      err.message,
      err.statusCode,
      err.errors || null
    ));
  }

  // 3. 频率限制错误 (429)
  if (err.statusCode === 429 || err.status === 429 || err.code === 429) {
    const retryAfter = err.retryAfter || 60;
    return res.status(429).json(Response.error(
      `您的操作过于频繁，请在 ${retryAfter} 秒后再试`,
      429,
      {
        retryAfter,
        suggestion: '请降低操作频率，或检查是否有程序在循环发送请求',
        limit: err.limit,
        remaining: err.remaining || 0
      }
    ));
  }

  // 4. 请求正在处理中 (425) - 幂等键相关
  if (err.statusCode === 425 || err.status === 425 || err.code === 425) {
    return res.status(425).json(Response.error(
      '您的请求正在处理中，请稍后再查看结果',
      425,
      {
        suggestion: '相同的请求正在处理，通常几秒钟内就会完成，请耐心等待',
        retryAfter: 2
      }
    ));
  }

  // 5. JSON解析错误 (如请求体不是有效的JSON)
  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json(Response.badRequest(
      '请求格式有问题，请检查您发送的JSON数据',
      {
        suggestion: '请确保JSON格式正确，引号使用双引号，逗号使用正确',
        example: '{"key": "value"} 是正确的格式'
      }
    ));
  }

  // 6. 请求体过大错误
  if (err.type === 'entity.too.large') {
    return res.status(413).json(Response.error(
      '您发送的数据太大了，请减少数据量',
      413,
      {
        suggestion: '如果是发布评论，请控制内容在1000字符以内',
        maxSize: '通常限制为100KB'
      }
    ));
  }

  // 7. 不支持的媒体类型
  if (err.type === 'entity.unsupported.type') {
    return res.status(415).json(Response.error(
      '不支持的内容类型',
      415,
      {
        suggestion: '请使用 Content-Type: application/json',
        supportedTypes: ['application/json']
      }
    ));
  }

  // 8. 类型错误 (如访问undefined的属性)
  if (err instanceof TypeError) {
    const isDev = process.env.NODE_ENV === 'development';
    return res.status(500).json(Response.error(
      isDev ? err.message : '服务器遇到了一些问题，请稍后再试',
      500,
      {
        suggestion: '这是一个内部错误，可能是临时的，请刷新页面或稍后重试',
        errorCode: isDev ? 'TYPE_ERROR' : undefined
      }
    ));
  }

  // 9. 范围错误
  if (err instanceof RangeError) {
    const isDev = process.env.NODE_ENV === 'development';
    return res.status(500).json(Response.error(
      isDev ? err.message : '服务器遇到了一些问题，请稍后再试',
      500,
      {
        suggestion: '这可能是由于数据范围超出限制导致的，请检查您的输入',
        errorCode: isDev ? 'RANGE_ERROR' : undefined
      }
    ));
  }

  // 10. 引用错误
  if (err instanceof ReferenceError) {
    const isDev = process.env.NODE_ENV === 'development';
    return res.status(500).json(Response.error(
      isDev ? err.message : '服务器遇到了一些问题，请稍后再试',
      500,
      {
        suggestion: '这是一个内部错误，可能是临时的，请刷新页面或稍后重试',
        errorCode: isDev ? 'REFERENCE_ERROR' : undefined
      }
    ));
  }

  // 11. 权限相关错误 (401, 403)
  if (err.statusCode === 401 || err.status === 401) {
    return res.status(401).json(Response.unauthorized(
      err.message || '您需要先登录才能进行此操作'
    ));
  }

  if (err.statusCode === 403 || err.status === 403) {
    return res.status(403).json(Response.forbidden(
      err.message || '您没有权限执行此操作'
    ));
  }

  // 12. 资源不存在错误 (404)
  if (err.statusCode === 404 || err.status === 404) {
    return res.status(404).json(Response.notFound(
      err.message || '您访问的内容不存在'
    ));
  }

  // 13. 资源冲突错误 (409)
  if (err.statusCode === 409 || err.status === 409) {
    return res.status(409).json(Response.error(
      err.message || '操作冲突，请刷新后重试',
      409,
      {
        suggestion: '这可能是由于其他用户同时操作导致的，请刷新页面后重试'
      }
    ));
  }

  // 14. 重复提交错误 (防重复提交中间件)
  if (err.isDuplicateSubmit || err.code === 'DUPLICATE_SUBMIT') {
    const waitTime = err.waitTime || 3;
    return res.status(429).json(Response.error(
      `您的操作太快了，请在 ${waitTime} 秒后再试`,
      429,
      {
        suggestion: '请不要频繁点击按钮，每次操作请间隔几秒',
        waitTime,
        errorCode: 'DUPLICATE_SUBMIT'
      }
    ));
  }

  // 15. 默认服务器错误 (500)
  // 生产环境不暴露具体错误信息
  const finalStatusCode = err.statusCode || 500;
  const finalMessage = process.env.NODE_ENV === 'development' 
    ? err.message 
    : '服务器遇到了一些问题，请稍后再试';
  
  res.status(finalStatusCode).json(Response.error(
    finalMessage,
    finalStatusCode,
    {
      suggestion: process.env.NODE_ENV === 'development' 
        ? '这是一个开发环境的错误提示' 
        : '如果问题持续存在，请联系技术支持',
      timestamp: new Date().toISOString()
    }
  ));
};

/**
 * 404处理中间件
 * 处理未匹配到路由的请求
 */
const notFoundHandler = (req, res, next) => {
  logger.warn('404 未找到:', {
    method: req.method,
    url: req.originalUrl,
    ip: req.ip || req.connection.remoteAddress
  });
  
  res.status(404).json(Response.notFound(`请求的接口不存在: ${req.method} ${req.originalUrl}`));
};

/**
 * 未捕获的异常处理
 * 用于处理Express之外的未捕获异常
 */
process.on('uncaughtException', (err) => {
  logger.error('未捕获的异常:', {
    error: err.message,
    stack: err.stack
  });
  
  // 给服务器一些时间来完成日志记录
  setTimeout(() => {
    process.exit(1);
  }, 1000);
});

/**
 * 未处理的Promise rejection处理
 */
process.on('unhandledRejection', (reason, promise) => {
  logger.error('未处理的Promise rejection:', {
    reason: reason instanceof Error ? reason.message : reason,
    stack: reason instanceof Error ? reason.stack : undefined
  });
});

module.exports = {
  errorHandler,
  notFoundHandler
};
