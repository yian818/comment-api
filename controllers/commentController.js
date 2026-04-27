const commentService = require('../services/commentService');
const Response = require('../utils/response');

/**
 * 评论控制器
 * 处理HTTP请求和响应
 */
class CommentController {
  /**
   * 发布评论
   * POST /api/comments
   */
  async createComment(req, res, next) {
    try {
      const { userId, articleId, content } = req.body;
      
      const comment = await commentService.createComment({
        userId,
        articleId,
        content
      });
      
      res.status(201).json(Response.success(comment, '评论发布成功'));
    } catch (error) {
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
      
      const result = await commentService.getCommentList({
        articleId,
        status,
        page,
        pageSize
      });
      
      res.json(Response.success(result, '获取评论列表成功'));
    } catch (error) {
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
      
      const comment = await commentService.getCommentById(id);
      
      if (!comment) {
        return res.status(404).json(Response.notFound('评论不存在'));
      }
      
      res.json(Response.success(comment, '获取评论详情成功'));
    } catch (error) {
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
      
      const deleted = await commentService.deleteComment(id);
      
      if (!deleted) {
        return res.status(404).json(Response.notFound('评论不存在'));
      }
      
      res.json(Response.success(null, '评论删除成功'));
    } catch (error) {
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
      
      const comment = await commentService.blockComment(id);
      
      if (!comment) {
        return res.status(404).json(Response.notFound('评论不存在'));
      }
      
      res.json(Response.success(comment, '评论屏蔽成功'));
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new CommentController();
