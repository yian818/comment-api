const { v4: uuidv4 } = require('uuid');

// 内存存储评论数据
let comments = [];

/**
 * 评论服务层
 * 处理评论的业务逻辑
 */
class CommentService {
  /**
   * 发布评论
   * @param {Object} commentData - 评论数据
   * @param {string} commentData.userId - 用户ID
   * @param {string} commentData.articleId - 文章ID
   * @param {string} commentData.content - 评论内容
   * @returns {Object} 创建的评论对象
   */
  async createComment(commentData) {
    const { userId, articleId, content } = commentData;
    
    const comment = {
      id: uuidv4(),
      userId,
      articleId,
      content,
      status: 'active', // active: 正常, blocked: 已屏蔽
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    
    comments.push(comment);
    return comment;
  }

  /**
   * 获取评论列表
   * @param {Object} query - 查询参数
   * @param {string} [query.articleId] - 文章ID（可选）
   * @param {string} [query.status] - 状态（可选）
   * @param {number} [query.page=1] - 页码
   * @param {number} [query.pageSize=10] - 每页数量
   * @returns {Object} 评论列表和分页信息
   */
  async getCommentList(query = {}) {
    const { articleId, status, page = 1, pageSize = 10 } = query;
    
    // 过滤评论
    let filteredComments = [...comments];
    
    if (articleId) {
      filteredComments = filteredComments.filter(c => c.articleId === articleId);
    }
    
    if (status) {
      filteredComments = filteredComments.filter(c => c.status === status);
    }
    
    // 按创建时间倒序排列
    filteredComments.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    
    // 分页处理
    const total = filteredComments.length;
    const totalPages = Math.ceil(total / pageSize);
    const startIndex = (page - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    const items = filteredComments.slice(startIndex, endIndex);
    
    return {
      items,
      pagination: {
        page: parseInt(page),
        pageSize: parseInt(pageSize),
        total,
        totalPages
      }
    };
  }

  /**
   * 根据ID获取评论
   * @param {string} id - 评论ID
   * @returns {Object|null} 评论对象或null
   */
  async getCommentById(id) {
    return comments.find(c => c.id === id) || null;
  }

  /**
   * 删除评论
   * @param {string} id - 评论ID
   * @returns {boolean} 是否删除成功
   */
  async deleteComment(id) {
    const index = comments.findIndex(c => c.id === id);
    
    if (index === -1) {
      return false;
    }
    
    comments.splice(index, 1);
    return true;
  }

  /**
   * 屏蔽评论
   * @param {string} id - 评论ID
   * @returns {Object|null} 屏蔽后的评论对象或null
   * @returns {Object} result - 结果对象
   * @returns {Object|null} result.comment - 评论对象
   * @returns {boolean} result.alreadyBlocked - 是否已屏蔽
   */
  async blockComment(id) {
    const comment = comments.find(c => c.id === id);
    
    if (!comment) {
      return {
        comment: null,
        alreadyBlocked: false,
        notFound: true
      };
    }
    
    // 检查是否已经被屏蔽
    if (comment.status === 'blocked') {
      return {
        comment,
        alreadyBlocked: true,
        notFound: false
      };
    }
    
    comment.status = 'blocked';
    comment.updatedAt = new Date().toISOString();
    
    return {
      comment,
      alreadyBlocked: false,
      notFound: false
    };
  }

  /**
   * 批量删除评论（可选扩展）
   * @param {string[]} ids - 评论ID数组
   * @returns {number} 删除的数量
   */
  async batchDeleteComments(ids) {
    let count = 0;
    for (const id of ids) {
      const deleted = await this.deleteComment(id);
      if (deleted) count++;
    }
    return count;
  }
}

module.exports = new CommentService();
