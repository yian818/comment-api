/**
 * 统一响应格式
 */
class Response {
  static success(data = null, message = '操作成功') {
    return {
      code: 200,
      message,
      data,
      timestamp: Date.now()
    };
  }

  static error(message = '操作失败', code = 500, errors = null) {
    const result = {
      code,
      message,
      timestamp: Date.now()
    };
    if (errors) {
      result.errors = errors;
    }
    return result;
  }

  static badRequest(message = '参数错误', errors = null) {
    return this.error(message, 400, errors);
  }

  static notFound(message = '资源不存在') {
    return this.error(message, 404);
  }

  static unauthorized(message = '未授权') {
    return this.error(message, 401);
  }

  static forbidden(message = '禁止访问') {
    return this.error(message, 403);
  }
}

module.exports = Response;
