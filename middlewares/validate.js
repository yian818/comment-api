const { validationResult } = require('express-validator');
const Response = require('../utils/response');

/**
 * 参数校验中间件
 * 检查express-validator的校验结果
 */
const validate = (req, res, next) => {
  const errors = validationResult(req);
  
  if (!errors.isEmpty()) {
    // 格式化错误信息
    const formattedErrors = errors.array().map(err => ({
      field: err.path,
      message: err.msg
    }));
    
    return res.status(400).json(Response.badRequest('参数校验失败', formattedErrors));
  }
  
  next();
};

module.exports = validate;
