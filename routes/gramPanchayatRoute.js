import express from 'express';
import {
    getGramPanchayatData,
    createGramPanchayat,
    updateGramPanchayat,
    deleteGramPanchayat,
} from '../controller/gramPanchayatController.js';
import Auth from '../middleware/authMiddleware.js';

const gramPanchayatRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: GramPanchayat
 *   description: Gram panchayat master APIs (block wise)
 */

/**
 * @swagger
 * /api/gram-panchayat/create:
 *   post:
 *     summary: Create a gram panchayat
 *     tags: [GramPanchayat]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [blockId, name]
 *             properties:
 *               blockId:
 *                 type: string
 *                 format: uuid
 *               name:
 *                 type: string
 *                 example: Bopal
 *               code:
 *                 type: string
 *                 example: "23125"
 *               geojson:
 *                 type: object
 *                 nullable: true
 *               status:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       201:
 *         description: Gram panchayat created successfully
 *       400:
 *         description: Validation error or gram panchayat already exists
 *       404:
 *         description: Block not found
 */
gramPanchayatRouter.post('/create', Auth, createGramPanchayat);

/**
 * @swagger
 * /api/gram-panchayat/list:
 *   get:
 *     summary: Get gram panchayats with code and geojson (optionally of one block)
 *     tags: [GramPanchayat]
 *     parameters:
 *       - in: query
 *         name: blockId
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: List of gram panchayats
 *       400:
 *         description: Invalid block id
 */
gramPanchayatRouter.get('/list', Auth, getGramPanchayatData);

/**
 * @swagger
 * /api/gram-panchayat/update/{id}:
 *   put:
 *     summary: Update a gram panchayat
 *     tags: [GramPanchayat]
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
 *               blockId:
 *                 type: string
 *                 format: uuid
 *               name:
 *                 type: string
 *                 example: Bopal
 *               code:
 *                 type: string
 *                 example: "23125"
 *               geojson:
 *                 type: object
 *                 nullable: true
 *               status:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Gram panchayat updated successfully
 *       400:
 *         description: Validation error or duplicate gram panchayat
 *       404:
 *         description: Gram panchayat or block not found
 */
gramPanchayatRouter.put('/update/:id', Auth, updateGramPanchayat);

/**
 * @swagger
 * /api/gram-panchayat/delete/{id}:
 *   delete:
 *     summary: Delete a gram panchayat (soft delete)
 *     tags: [GramPanchayat]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Gram panchayat deleted successfully
 *       404:
 *         description: Gram panchayat not found
 */
gramPanchayatRouter.delete('/delete/:id', Auth, deleteGramPanchayat);

export default gramPanchayatRouter;