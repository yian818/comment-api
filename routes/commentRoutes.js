const express = require('express');
const { body, query, param } = require('express-validator');
const commentController = require('../controllers/commentController');
const validate = require('../middlewares/validate');

const router = express.Router();

// 参数校验规则
const createCommentRules = [
  body('userId')
    .notEmpty()
    .withMessage('用户ID不能为空')
    .isString()
    .withMessage('用户ID必须是字符串'),
  body('articleId')
    .notEmpty()
    .withMessage('文章ID不能为空')
    .isString()
    .withMessage('文章ID必须是字符串'),
  body('content')
    .notEmpty()
    .withMessage('评论内容不能为空')
    .isString()
    .withMessage('评论内容必须是字符串')
    .isLength({ min: 1, max: 1000 })
    .withMessage('评论内容长度必须在1-1000字符之间'),
  validate
];

const getCommentListRules = [
  query('articleId')
    .optional()
    .isString()
    .withMessage('文章ID必须是字符串'),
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
    .withMessage('评论ID必须是字符串'),
  validate
];

const deleteCommentRules = [
  param('id')
    .notEmpty()
    .withMessage('评论ID不能为空')
    .isString()
    .withMessage('评论ID必须是字符串'),
  validate
];

const blockCommentRules = [
  param('id')
    .notEmpty()
    .withMessage('评论ID不能为空')
    .isString()
    .withMessage('评论ID必须是字符串'),
  validate
];

// 评论路由
router.post('/', createCommentRules, commentController.createComment);
router.get('/', getCommentListRules, commentController.getCommentList);
router.get('/:id', getCommentByIdRules, commentController.getCommentById);
router.delete('/:id', deleteCommentRules, commentController.deleteComment);
router.put('/:id/block', blockCommentRules, commentController.blockComment);

module.exports = router;
