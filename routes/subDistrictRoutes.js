import express from 'express';
import {
    getSubDistrictData,
    createSubDistrict,
    updateSubDistrict,
    deleteSubDistrict,
} from '../controller/subDistrictController.js';
import Auth from '../middleware/authMiddleware.js';

const subDistrictRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: SubDistrict
 *   description: Sub-district master APIs (district wise)
 */

/**
 * @swagger
 * /api/sub-district/create:
 *   post:
 *     summary: Create a sub-district
 *     tags: [SubDistrict]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [districtId, name]
 *             properties:
 *               districtId:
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
 *         description: Sub-district created successfully
 *       400:
 *         description: Validation error or sub-district already exists
 *       404:
 *         description: District not found
 */
subDistrictRouter.post('/create', Auth, createSubDistrict);

/**
 * @swagger
 * /api/sub-district/list:
 *   get:
 *     summary: Get sub-districts (optionally of one district)
 *     tags: [SubDistrict]
 *     parameters:
 *       - in: query
 *         name: districtId
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: List of sub-districts
 *       400:
 *         description: Invalid district id
 */
subDistrictRouter.get('/list', Auth, getSubDistrictData);

/**
 * @swagger
 * /api/sub-district/update/{id}:
 *   put:
 *     summary: Update a sub-district
 *     tags: [SubDistrict]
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
 *               districtId:
 *                 type: string
 *                 format: uuid
 *               name:
 *                 type: string
 *                 example: Daskroi
 *               status:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Sub-district updated successfully
 *       400:
 *         description: Validation error or duplicate sub-district
 *       404:
 *         description: Sub-district or district not found
 */
subDistrictRouter.put('/update/:id', Auth, updateSubDistrict);

/**
 * @swagger
 * /api/sub-district/delete/{id}:
 *   delete:
 *     summary: Delete a sub-district (soft delete)
 *     tags: [SubDistrict]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Sub-district deleted successfully
 *       404:
 *         description: Sub-district not found
 */
subDistrictRouter.delete('/delete/:id', Auth, deleteSubDistrict);

export default subDistrictRouter;
