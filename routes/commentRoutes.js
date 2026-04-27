const express = require('express');
const { body, query, param, header } = require('express-validator');
const commentController = require('../controllers/commentController');
const validate = require('../middlewares/validate');
const { authenticate, isCommentOwner, isCommentOwnerOrAdmin } = require('../middlewares/auth');

const router = express.Router();

// 参数校验规则
const createCommentRules = [
  // 从请求头获取用户ID（模拟登录状态）
  header('x-user-id')
    .notEmpty()
    .withMessage('请先登录，缺少用户认证信息')
    .isString()
    .withMessage('用户ID格式错误'),
  body('articleId')
    .notEmpty()
    .withMessage('文章ID不能为空')
    .isString()
    .withMessage('文章ID必须是字符串')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('文章ID长度必须在1-100字符之间'),
  body('content')
    .notEmpty()
    .withMessage('评论内容不能为空')
    .isString()
    .withMessage('评论内容必须是字符串')
    .trim()
    .isLength({ min: 1, max: 1000 })
    .withMessage('评论内容长度必须在1-1000字符之间')
    .custom((value) => {
      // 检查是否全是空格
      if (value.trim().length === 0) {
        throw new Error('评论内容不能全是空格');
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
    .withMessage('文章ID必须是字符串')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('文章ID长度必须在1-100字符之间'),
  query('status')
    .optional()
    .isIn(['active', 'blocked'])
    .withMessage('状态值必须是active或blocked'),
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('页码必须是大于0的整数')
    .toInt(),
  query('pageSize')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('每页数量必须是1-100之间的整数')
    .toInt(),
  validate
];

const getCommentByIdRules = [
  param('id')
    .notEmpty()
    .withMessage('评论ID不能为空')
    .isString()
    .withMessage('评论ID必须是字符串')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('评论ID长度必须在1-100字符之间'),
  validate
];

const deleteCommentRules = [
  header('x-user-id')
    .notEmpty()
    .withMessage('请先登录，缺少用户认证信息')
    .isString()
    .withMessage('用户ID格式错误'),
  param('id')
    .notEmpty()
    .withMessage('评论ID不能为空')
    .isString()
    .withMessage('评论ID必须是字符串')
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
    .withMessage('请先登录，缺少用户认证信息')
    .isString()
    .withMessage('用户ID格式错误'),
  param('id')
    .notEmpty()
    .withMessage('评论ID不能为空')
    .isString()
    .withMessage('评论ID必须是字符串')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('评论ID长度必须在1-100字符之间'),
  validate,
  authenticate,
  isCommentOwnerOrAdmin
];

// 评论路由
router.post('/', createCommentRules, commentController.createComment);
router.get('/', getCommentListRules, commentController.getCommentList);
router.get('/:id', getCommentByIdRules, commentController.getCommentById);
router.delete('/:id', deleteCommentRules, commentController.deleteComment);
router.put('/:id/block', blockCommentRules, commentController.blockComment);

module.exports = router;
