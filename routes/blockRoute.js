import express from 'express';
import { getBlockData, createBlock, updateBlock, deleteBlock } from '../controller/blockController.js';
import Auth from '../middleware/authMiddleware.js';

const blockRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: Block
 *   description: Block master APIs (sub-district wise)
 */

/**
 * @swagger
 * /api/block/create:
 *   post:
 *     summary: Create a block
 *     tags: [Block]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [subDistrictId, name]
 *             properties:
 *               subDistrictId:
 *                 type: string
 *                 format: uuid
 *               name:
 *                 type: string
 *                 example: Daskroi
 *               status:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       201:
 *         description: Block created successfully
 *       400:
 *         description: Validation error or block already exists
 *       404:
 *         description: Sub-district not found
 */
blockRouter.post('/create', Auth, createBlock);

/**
 * @swagger
 * /api/block/list:
 *   get:
 *     summary: Get blocks (optionally of one sub-district)
 *     tags: [Block]
 *     parameters:
 *       - in: query
 *         name: subDistrictId
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: List of blocks
 *       400:
 *         description: Invalid sub-district id
 */
blockRouter.get('/list', Auth, getBlockData);

/**
 * @swagger
 * /api/block/update/{id}:
 *   put:
 *     summary: Update a block
 *     tags: [Block]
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
 *             required: [name]
 *             properties:
 *               subDistrictId:
 *                 type: string
 *                 format: uuid
 *               name:
 *                 type: string
 *                 example: Daskroi
 *               status:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Block updated successfully
 *       400:
 *         description: Validation error or duplicate block
 *       404:
 *         description: Block or sub-district not found
 */
blockRouter.put('/update/:id', Auth, updateBlock);

/**
 * @swagger
 * /api/block/delete/{id}:
 *   delete:
 *     summary: Delete a block (soft delete)
 *     tags: [Block]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Block deleted successfully
 *       404:
 *         description: Block not found
 */
blockRouter.delete('/delete/:id', Auth, deleteBlock);

export default blockRouter;