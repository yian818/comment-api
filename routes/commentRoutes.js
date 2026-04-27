const express = require('express');
const { body, query, param, header } = require('express-validator');
const commentController = require('../controllers/commentController');
const validate = require('../middlewares/validate');
const { authenticate, isCommentOwner, isCommentOwnerOrAdmin } = require('../middlewares/auth');
const { preventDuplicateSubmitFast, preventDuplicateSubmitMedium } = require('../middlewares/preventDuplicateSubmit');
const { idempotencyKeyOptional } = require('../middlewares/idempotency');
const { rateLimitMedium, rateLimitStrict, rateLimitCommentCreate } = require('../middlewares/rateLimit');

const router = express.Router();

// 参数校验规则
const createCommentRules = [
  // 从请求头获取用户ID（模拟登录状态）
  header('x-user-id')
    .notEmpty()
    .withMessage('请先登录，您需要提供有效的用户身份信息')
    .isString()
    .withMessage('用户ID格式不正确，请检查您的登录状态')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('用户ID长度必须在1-100字符之间'),
  body('articleId')
    .notEmpty()
    .withMessage('文章ID不能为空，请确认您要评论的文章')
    .isString()
    .withMessage('文章ID格式不正确')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('文章ID长度必须在1-100字符之间'),
  body('content')
    .notEmpty()
    .withMessage('评论内容不能为空，请输入您想说的话')
    .isString()
    .withMessage('评论内容格式不正确')
    .trim()
    .isLength({ min: 1, max: 1000 })
    .withMessage('评论内容太长了，请控制在1000字符以内（约300-500个汉字）')
    .custom((value) => {
      if (value.trim().length === 0) {
        throw new Error('评论内容不能只有空格，请输入有意义的内容');
      }
      // 检查是否包含过多重复字符
      if (/([a-zA-Z0-9\u4e00-\u9fa5])\1{10,}/.test(value)) {
        throw new Error('评论内容包含过多重复字符，请修改后再试');
      }
      return true;
    }),
  validate,
  authenticate
];

const getCommentListRules = [
  query('articleId')
    .optional()
    .isString()
    .withMessage('文章ID格式不正确')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('文章ID长度必须在1-100字符之间'),
  query('status')
    .optional()
    .isIn(['active', 'blocked'])
    .withMessage('状态值不正确，只能是active（正常）或blocked（已屏蔽）'),
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('页码必须是大于0的整数，如1、2、3')
    .toInt(),
  query('pageSize')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('每页数量必须是1-100之间的整数，建议使用10、20、50')
    .toInt(),
  validate
];

const getCommentByIdRules = [
  param('id')
    .notEmpty()
    .withMessage('评论ID不能为空，请确认您要查看的评论')
    .isString()
    .withMessage('评论ID格式不正确')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('评论ID长度必须在1-100字符之间'),
  validate
];

const deleteCommentRules = [
  header('x-user-id')
    .notEmpty()
    .withMessage('请先登录，您需要提供有效的用户身份信息')
    .isString()
    .withMessage('用户ID格式不正确，请检查您的登录状态')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('用户ID长度必须在1-100字符之间'),
  param('id')
    .notEmpty()
    .withMessage('评论ID不能为空，请确认您要删除的评论')
    .isString()
    .withMessage('评论ID格式不正确')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('评论ID长度必须在1-100字符之间'),
  validate,
  authenticate,
  isCommentOwnerOrAdmin
];

const blockCommentRules = [
  header('x-user-id')
    .notEmpty()
    .withMessage('请先登录，您需要提供有效的用户身份信息')
    .isString()
    .withMessage('用户ID格式不正确，请检查您的登录状态')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('用户ID长度必须在1-100字符之间'),
  param('id')
    .notEmpty()
    .withMessage('评论ID不能为空，请确认您要屏蔽的评论')
    .isString()
    .withMessage('评论ID格式不正确')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('评论ID长度必须在1-100字符之间'),
  validate,
  authenticate,
  isCommentOwnerOrAdmin
];

// 评论路由
// 发布评论：频率限制（针对每篇文章每分钟5次）+ 防重复提交（2秒窗口）+ 幂等键
router.post('/', 
  rateLimitCommentCreate,
  preventDuplicateSubmitFast,
  idempotencyKeyOptional,
  createCommentRules, 
  commentController.createComment
);

// 查询评论列表：中等频率限制
router.get('/', 
  rateLimitMedium,
  getCommentListRules, 
  commentController.getCommentList
);

// 查询评论详情：中等频率限制
router.get('/:id', 
  rateLimitMedium,
  getCommentByIdRules, 
  commentController.getCommentById
);

// 删除评论：严格频率限制 + 防重复提交（5秒窗口）
router.delete('/:id', 
  rateLimitStrict,
  preventDuplicateSubmitMedium,
  idempotencyKeyOptional,
  deleteCommentRules, 
  commentController.deleteComment
);

// 屏蔽评论：严格频率限制 + 防重复提交（5秒窗口）
router.put('/:id/block', 
  rateLimitStrict,
  preventDuplicateSubmitMedium,
  idempotencyKeyOptional,
  blockCommentRules, 
  commentController.blockComment
);

module.exports = router;
