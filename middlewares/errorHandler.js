const Response = require('../utils/response');

/**
 * 全局异常处理中间件
 */
const errorHandler = (err, req, res, next) => {
  console.error('Error:', err.message);
  console.error(err.stack);

  // 参数校验错误
  if (err.name === 'ValidationError') {
    return res.status(400).json(Response.badRequest(err.message, err.details));
  }

  // 默认错误
  const statusCode = err.statusCode || 500;
  const message = err.message || '服务器内部错误';
  
  res.status(statusCode).json(Response.error(message, statusCode));
};

/**
 * 404处理
 */
const notFoundHandler = (req, res, next) => {
  res.status(404).json(Response.notFound('请求的接口不存在'));
};

module.exports = {
  errorHandler,
  notFoundHandler
};
