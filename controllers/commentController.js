const commentService = require('../services/commentService');
const Response = require('../utils/response');
const { logger } = require('../middlewares/requestLogger');

/**
 * 评论控制器
 * 处理HTTP请求和响应
 * 所有接口都使用统一的返回格式
 */
class CommentController {
  /**
   * 发布评论
   * POST /api/comments
   */
  async createComment(req, res, next) {
    try {
      const userId = req.userId || req.headers['x-user-id'];
      const { articleId, content } = req.body;
      
      logger.info('发布评论请求:', {
        userId,
        articleId,
        contentLength: content ? content.length : 0
      });
      
      const comment = await commentService.createComment({
        userId,
        articleId,
        content: content.trim()
      });
      
      logger.info('评论发布成功:', {
        commentId: comment.id,
        userId
      });
      
      res.status(201).json(Response.created(comment, '评论发布成功'));
    } catch (error) {
      logger.error('发布评论失败:', {
        error: error.message,
        userId: req.userId
      });
      next(error);
    }
  }

  /**
   * 获取评论列表
   * GET /api/comments
   */
  async getCommentList(req, res, next) {
    try {
      const { articleId, status, page, pageSize } = req.query;
      
      logger.debug('获取评论列表请求:', {
        articleId,
        status,
        page,
        pageSize
      });
      
      const result = await commentService.getCommentList({
        articleId,
        status,
        page,
        pageSize
      });
      
      // 使用统一的分页响应格式
      res.json(Response.paginated(
        result.items,
        result.pagination,
        '获取评论列表成功'
      ));
    } catch (error) {
      logger.error('获取评论列表失败:', {
        error: error.message
      });
      next(error);
    }
  }

  /**
   * 根据ID获取评论详情
   * GET /api/comments/:id
   */
  async getCommentById(req, res, next) {
    try {
      const { id } = req.params;
      
      logger.debug('获取评论详情请求:', { commentId: id });
      
      const comment = await commentService.getCommentById(id);
      
      if (!comment) {
        logger.warn('评论不存在:', { commentId: id });
        return res.status(404).json(Response.notFound('评论不存在'));
      }
      
      res.json(Response.success(comment, '获取评论详情成功'));
    } catch (error) {
      logger.error('获取评论详情失败:', {
        error: error.message,
        commentId: req.params.id
      });
      next(error);
    }
  }

  /**
   * 删除评论
   * DELETE /api/comments/:id
   */
  async deleteComment(req, res, next) {
    try {
      const { id } = req.params;
      const userId = req.userId;
      
      logger.info('删除评论请求:', {
        commentId: id,
        userId
      });
      
      // 权限校验已经在中间件中完成，这里直接执行删除
      const deleted = await commentService.deleteComment(id);
      
      if (!deleted) {
        logger.warn('删除评论失败：评论不存在', { commentId: id });
        return res.status(404).json(Response.notFound('评论不存在'));
      }
      
      logger.info('评论删除成功:', {
        commentId: id,
        userId
      });
      
      // 对于删除操作，可以返回200或204
      // 这里返回200，并使用noContent格式
      res.json(Response.success(null, '评论删除成功', 200));
    } catch (error) {
      logger.error('删除评论失败:', {
        error: error.message,
        commentId: req.params.id,
        userId: req.userId
      });
      next(error);
    }
  }

  /**
   * 屏蔽评论
   * PUT /api/comments/:id/block
   */
  async blockComment(req, res, next) {
    try {
      const { id } = req.params;
      const userId = req.userId;
      
      logger.info('屏蔽评论请求:', {
        commentId: id,
        userId
      });
      
      const result = await commentService.blockComment(id);
      
      if (result.notFound) {
        logger.warn('屏蔽评论失败：评论不存在', { commentId: id });
        return res.status(404).json(Response.notFound('评论不存在'));
      }
      
      if (result.alreadyBlocked) {
        logger.warn('屏蔽评论失败：评论已被屏蔽', { commentId: id });
        return res.status(400).json(Response.badRequest('评论已被屏蔽，无需重复操作'));
      }
      
      logger.info('评论屏蔽成功:', {
        commentId: id,
        userId
      });
      
      res.json(Response.success(result.comment, '评论屏蔽成功'));
    } catch (error) {
      logger.error('屏蔽评论失败:', {
        error: error.message,
        commentId: req.params.id,
        userId: req.userId
      });
      next(error);
    }
  }
}

module.exports = new CommentController();
