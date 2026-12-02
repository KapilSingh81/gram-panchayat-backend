import express from 'express';
import { getDistrictData, createDistrict, updateDistrict, deleteDistrict } from '../controller/districtController.js';
import Auth from '../middleware/authMiddleware.js';

const districtRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: District
 *   description: District master APIs (state wise)
 */

/**
 * @swagger
 * /api/district/create:
 *   post:
 *     summary: Create a district
 *     tags: [District]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [stateId, name]
 *             properties:
 *               stateId:
 *                 type: string
 *                 format: uuid
 *               name:
 *                 type: string
 *                 example: Ahmedabad
 *               status:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       201:
 *         description: District created successfully
 *       400:
 *         description: Validation error or district already exists
 *       404:
 *         description: State not found
 */
districtRouter.post('/create', Auth, createDistrict);

/**
 * @swagger
 * /api/district/list:
 *   get:
 *     summary: Get districts (optionally of one state)
 *     tags: [District]
 *     parameters:
 *       - in: query
 *         name: stateId
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: List of districts
 *       400:
 *         description: Invalid state id
 */
districtRouter.get('/list', Auth, getDistrictData);

/**
 * @swagger
 * /api/district/update/{id}:
 *   put:
 *     summary: Update a district
 *     tags: [District]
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
 *               stateId:
 *                 type: string
 *                 format: uuid
 *               name:
 *                 type: string
 *                 example: Ahmedabad
 *               status:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: District updated successfully
 *       400:
 *         description: Validation error or duplicate district
 *       404:
 *         description: District or state not found
 */
districtRouter.put('/update/:id', Auth, updateDistrict);

/**
 * @swagger
 * /api/district/delete/{id}:
 *   delete:
 *     summary: Delete a district (soft delete)
 *     tags: [District]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: District deleted successfully
 *       404:
 *         description: District not found
 */
districtRouter.delete('/delete/:id', Auth, deleteDistrict);

export default districtRouter;