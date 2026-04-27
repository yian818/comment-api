/**
 * 统一响应格式
 * 所有API接口都使用此格式返回数据
 */
class Response {
  /**
   * 成功响应
   * @param {*} data - 返回的数据
   * @param {string} message - 成功消息
   * @param {number} code - 状态码
   * @returns {Object} 标准化的响应对象
   */
  static success(data = null, message = '操作成功', code = 200) {
    return {
      code,
      message,
      data,
      success: true,
      timestamp: Date.now(),
      timestampISO: new Date().toISOString()
    };
  }

  /**
   * 创建成功响应（用于POST创建资源）
   * @param {*} data - 创建的资源数据
   * @param {string} message - 成功消息
   * @returns {Object} 标准化的响应对象
   */
  static created(data = null, message = '创建成功') {
    return this.success(data, message, 201);
  }

  /**
   * 无内容响应（用于DELETE操作）
   * @param {string} message - 成功消息
   * @returns {Object} 标准化的响应对象
   */
  static noContent(message = '删除成功') {
    return this.success(null, message, 204);
  }

  /**
   * 错误响应
   * @param {string} message - 错误消息
   * @param {number} code - 错误状态码
   * @param {*} errors - 详细错误信息（如参数校验错误）
   * @returns {Object} 标准化的响应对象
   */
  static error(message = '操作失败', code = 500, errors = null) {
    const result = {
      code,
      message,
      data: null,
      success: false,
      timestamp: Date.now(),
      timestampISO: new Date().toISOString()
    };
    
    if (errors !== null && errors !== undefined) {
      result.errors = errors;
    }
    
    return result;
  }

  /**
   * 参数错误响应 (400)
   * @param {string} message - 错误消息
   * @param {*} errors - 详细错误信息
   * @returns {Object} 标准化的响应对象
   */
  static badRequest(message = '请求参数错误', errors = null) {
    return this.error(message, 400, errors);
  }

  /**
   * 资源不存在响应 (404)
   * @param {string} message - 错误消息
   * @returns {Object} 标准化的响应对象
   */
  static notFound(message = '资源不存在') {
    return this.error(message, 404);
  }

  /**
   * 未授权响应 (401)
   * @param {string} message - 错误消息
   * @returns {Object} 标准化的响应对象
   */
  static unauthorized(message = '未授权访问') {
    return this.error(message, 401);
  }

  /**
   * 禁止访问响应 (403)
   * @param {string} message - 错误消息
   * @returns {Object} 标准化的响应对象
   */
  static forbidden(message = '禁止访问') {
    return this.error(message, 403);
  }

  /**
   * 资源冲突响应 (409)
   * @param {string} message - 错误消息
   * @returns {Object} 标准化的响应对象
   */
  static conflict(message = '资源冲突') {
    return this.error(message, 409);
  }

  /**
   * 服务器内部错误响应 (500)
   * @param {string} message - 错误消息
   * @returns {Object} 标准化的响应对象
   */
  static internalServerError(message = '服务器内部错误') {
    return this.error(message, 500);
  }

  /**
   * 服务不可用响应 (503)
   * @param {string} message - 错误消息
   * @returns {Object} 标准化的响应对象
   */
  static serviceUnavailable(message = '服务暂不可用') {
    return this.error(message, 503);
  }

  /**
   * 分页列表响应
   * @param {Array} items - 数据列表
   * @param {Object} pagination - 分页信息
   * @param {string} message - 成功消息
   * @returns {Object} 标准化的响应对象
   */
  static paginated(items = [], pagination = {}, message = '获取列表成功') {
    return this.success({
      items,
      pagination: {
        page: pagination.page || 1,
        pageSize: pagination.pageSize || 10,
        total: pagination.total || 0,
        totalPages: pagination.totalPages || 0,
        hasNext: pagination.page < pagination.totalPages,
        hasPrev: pagination.page > 1
      }
    }, message, 200);
  }
}

module.exports = Response;
