const { ForbiddenError, UnauthorizedError } = require('../utils/errors');
const commentService = require('../services/commentService');
const Response = require('../utils/response');
const { logger } = require('../middlewares/requestLogger');

/**
 * 权限校验中间件
 */

/**
 * 验证用户是否登录（简单实现，实际项目中应该使用JWT）
 * 从请求头中获取 userId，用于模拟用户登录状态
 */
const authenticate = (req, res, next) => {
  // 从请求头获取用户ID（实际项目中应该从JWT token解析）
  const userId = req.headers['x-user-id'];
  
  if (!userId) {
    logger.warn('未授权访问：缺少用户ID');
    return res.status(401).json(Response.unauthorized('请先登录'));
  }
  
  // 将用户ID附加到请求对象
  req.userId = userId;
  next();
};

/**
 * 验证用户是否是评论的作者
 * 需要先通过 authenticate 中间件
 */
const isCommentOwner = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.userId;
    
    if (!userId) {
      return res.status(401).json(Response.unauthorized('请先登录'));
    }
    
    const comment = await commentService.getCommentById(id);
    
    if (!comment) {
      return res.status(404).json(Response.notFound('评论不存在'));
    }
    
    // 检查是否是评论作者或管理员
    // 简单实现：只有评论作者可以操作
    if (comment.userId !== userId) {
      logger.warn(`权限不足：用户 ${userId} 尝试操作评论 ${id}（作者：${comment.userId}）`);
      return res.status(403).json(Response.forbidden('权限不足，只能操作自己的评论'));
    }
    
    // 将评论对象附加到请求，方便后续使用
    req.comment = comment;
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * 管理员权限验证（可选扩展）
 */
const isAdmin = (req, res, next) => {
  // 简单实现：从请求头判断是否是管理员
  const isAdmin = req.headers['x-admin'] === 'true';
  
  if (!isAdmin) {
    logger.warn('权限不足：非管理员尝试访问');
    return res.status(403).json(Response.forbidden('需要管理员权限'));
  }
  
  req.isAdmin = true;
  next();
};

/**
 * 组合权限验证：管理员或评论作者都可以操作
 */
const isCommentOwnerOrAdmin = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.userId;
    const isAdminUser = req.headers['x-admin'] === 'true';
    
    if (!userId && !isAdminUser) {
      return res.status(401).json(Response.unauthorized('请先登录'));
    }
    
    const comment = await commentService.getCommentById(id);
    
    if (!comment) {
      return res.status(404).json(Response.notFound('评论不存在'));
    }
    
    // 管理员或评论作者可以操作
    if (!isAdminUser && comment.userId !== userId) {
      logger.warn(`权限不足：用户 ${userId} 尝试操作评论 ${id}（作者：${comment.userId}）`);
      return res.status(403).json(Response.forbidden('权限不足，只能操作自己的评论或需要管理员权限'));
    }
    
    req.comment = comment;
    req.isAdmin = isAdminUser;
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = {
  authenticate,
  isCommentOwner,
  isAdmin,
  isCommentOwnerOrAdmin
};
