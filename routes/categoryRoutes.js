// routes/categoryRoutes.js
import express from 'express';
import { getCategoryData, createCategory, updateCategory, deleteCategory } from '../controller/categoryController.js';
import Auth from '../middleware/authMiddleware.js';

const categoryRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: Category
 *   description: Category master APIs
 */

/**
 * @swagger
 * /api/category/create:
 *   post:
 *     summary: Create a category
 *     tags: [Category]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [category_name]
 *             properties:
 *               category_name:
 *                 type: string
 *                 maxLength: 255
 *                 example: General
 *               remarks:
 *                 type: string
 *                 maxLength: 255
 *                 nullable: true
 *                 description: Optional. On update, omit to keep the current value, send "" to clear.
 *                 example: Default category for general applicants
 *               status:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       201:
 *         description: Category created successfully
 *       400:
 *         description: Validation error or category already exists
 */
categoryRouter.post('/create', Auth, createCategory);

/**
 * @swagger
 * /api/category/list:
 *   get:
 *     summary: Get all categories
 *     tags: [Category]
 *     responses:
 *       200:
 *         description: List of categories
 */
categoryRouter.get('/list', Auth, getCategoryData);

/**
 * @swagger
 * /api/category/update/{id}:
 *   put:
 *     summary: Update a category
 *     tags: [Category]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [category_name]
 *             properties:
 *               category_name:
 *                 type: string
 *                 maxLength: 255
 *                 example: OBC
 *               remarks:
 *                 type: string
 *                 maxLength: 255
 *                 nullable: true
 *                 description: Optional. On update, omit to keep the current value, send "" to clear.
 *                 example: Default category for general applicants
 *               status:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Category updated successfully
 *       400:
 *         description: Validation error, invalid id, or duplicate category
 *       404:
 *         description: Category not found
 */
categoryRouter.put('/update/:id', Auth, updateCategory);

/**
 * @swagger
 * /api/category/delete/{id}:
 *   delete:
 *     summary: Delete a category (soft delete)
 *     tags: [Category]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Category deleted successfully
 *       400:
 *         description: Invalid category id
 *       404:
 *         description: Category not found
 */
categoryRouter.delete('/delete/:id', Auth, deleteCategory);

export default categoryRouter;