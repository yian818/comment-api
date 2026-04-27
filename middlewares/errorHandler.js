const Response = require('../utils/response');
const { logger } = require('../middlewares/requestLogger');

/**
 * 全局异常处理中间件
 * 处理各种类型的错误并返回统一的响应格式
 */
const errorHandler = (err, req, res, next) => {
  // 记录错误日志
  logger.error('请求处理异常:', {
    method: req.method,
    url: req.originalUrl,
    ip: req.ip || req.connection.remoteAddress,
    error: err.message,
    stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
  });

  // 1. 参数校验错误 (express-validator)
  if (err.name === 'ValidationError' || err.errors) {
    return res.status(400).json(Response.badRequest(
      err.message || '参数校验失败',
      err.errors || null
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

  // 3. JSON解析错误 (如请求体不是有效的JSON)
  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json(Response.badRequest('请求体格式错误，请检查JSON格式'));
  }

  // 4. 请求体过大错误
  if (err.type === 'entity.too.large') {
    return res.status(413).json(Response.error('请求体过大', 413));
  }

  // 5. 不支持的媒体类型
  if (err.type === 'entity.unsupported.type') {
    return res.status(415).json(Response.error('不支持的媒体类型', 415));
  }

  // 6. 类型错误 (如访问undefined的属性)
  if (err instanceof TypeError) {
    return res.status(500).json(Response.error(
      process.env.NODE_ENV === 'development' ? err.message : '服务器内部错误',
      500
    ));
  }

  // 7. 范围错误
  if (err instanceof RangeError) {
    return res.status(500).json(Response.error(
      process.env.NODE_ENV === 'development' ? err.message : '服务器内部错误',
      500
    ));
  }

  // 8. 引用错误
  if (err instanceof ReferenceError) {
    return res.status(500).json(Response.error(
      process.env.NODE_ENV === 'development' ? err.message : '服务器内部错误',
      500
    ));
  }

  // 9. 权限相关错误 (401, 403)
  if (err.statusCode === 401 || err.status === 401) {
    return res.status(401).json(Response.unauthorized(err.message || '未授权访问'));
  }

  if (err.statusCode === 403 || err.status === 403) {
    return res.status(403).json(Response.forbidden(err.message || '禁止访问'));
  }

  // 10. 资源不存在错误 (404)
  if (err.statusCode === 404 || err.status === 404) {
    return res.status(404).json(Response.notFound(err.message || '资源不存在'));
  }

  // 11. 资源冲突错误 (409)
  if (err.statusCode === 409 || err.status === 409) {
    return res.status(409).json(Response.error(
      err.message || '资源冲突',
      409
    ));
  }

  // 12. 默认服务器错误 (500)
  // 生产环境不暴露具体错误信息
  const statusCode = err.statusCode || 500;
  const message = process.env.NODE_ENV === 'development' 
    ? err.message 
    : '服务器内部错误，请稍后重试';
  
  res.status(statusCode).json(Response.error(message, statusCode));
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
