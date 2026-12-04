// routes/spocRoutes.js
import express from 'express';
import { getSpocData, createSpoc, updateSpoc, deleteSpoc } from '../controller/spocController.js';
import Auth from '../middleware/authMiddleware.js';

const spocRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: SPOC Old
 *   description: SPOC master APIs (single or multiple village assignment)
 */

/**
 * @swagger
 * /api/spoc/create:
 *   post:
 *     summary: Create a SPOC
 *     tags: [SPOC]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [username, email, password, confirmPassword, fullName, phoneNumber, spocType, villageIds]
 *             properties:
 *               username:
 *                 type: string
 *                 maxLength: 100
 *                 example: spoc_shela
 *               email:
 *                 type: string
 *                 format: email
 *                 example: spoc@example.com
 *               password:
 *                 type: string
 *                 minLength: 8
 *                 example: Secret@123
 *               confirmPassword:
 *                 type: string
 *                 example: Secret@123
 *               fullName:
 *                 type: string
 *                 example: Ramesh Patel
 *               phoneNumber:
 *                 type: string
 *                 description: 10 digit number
 *                 example: "9876543210"
 *               spocType:
 *                 type: string
 *                 enum: [SINGLE, MULTIPLE]
 *                 example: MULTIPLE
 *               stateId:
 *                 type: string
 *                 format: uuid
 *               districtId:
 *                 type: string
 *                 format: uuid
 *               subDistrictId:
 *                 type: string
 *                 format: uuid
 *               blockId:
 *                 type: string
 *                 format: uuid
 *               gramPanchayatId:
 *                 type: string
 *                 format: uuid
 *               villageIds:
 *                 type: array
 *                 description: Exactly one id for SINGLE, one or more for MULTIPLE. Must belong to gramPanchayatId (or blockId).
 *                 items:
 *                   type: string
 *                   format: uuid
 *               status:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       201:
 *         description: SPOC created successfully
 *       400:
 *         description: Validation error, duplicate username/email, or invalid villages
 *       404:
 *         description: State, district, sub-district, block or gram panchayat not found
 */
spocRouter.post('/create', Auth, createSpoc);

/**
 * @swagger
 * /api/spoc/list:
 *   get:
 *     summary: Get SPOCs with area names and village details
 *     tags: [SPOC]
 *     parameters:
 *       - in: query
 *         name: subDistrictId
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: blockId
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: gramPanchayatId
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: villageId
 *         description: Only SPOCs assigned to this village
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: spocType
 *         schema:
 *           type: string
 *           enum: [SINGLE, MULTIPLE]
 *     responses:
 *       200:
 *         description: List of SPOCs
 *       400:
 *         description: Invalid filter value
 */
spocRouter.get('/list', Auth, getSpocData);

/**
 * @swagger
 * /api/spoc/update/{id}:
 *   put:
 *     summary: Update a SPOC (password optional)
 *     tags: [SPOC]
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
 *             required: [username, email, fullName, phoneNumber]
 *             properties:
 *               username:
 *                 type: string
 *               email:
 *                 type: string
 *                 format: email
 *               password:
 *                 type: string
 *                 description: Send only to change the password
 *               confirmPassword:
 *                 type: string
 *               fullName:
 *                 type: string
 *               phoneNumber:
 *                 type: string
 *               spocType:
 *                 type: string
 *                 enum: [SINGLE, MULTIPLE]
 *               stateId:
 *                 type: string
 *                 format: uuid
 *               districtId:
 *                 type: string
 *                 format: uuid
 *               subDistrictId:
 *                 type: string
 *                 format: uuid
 *               blockId:
 *                 type: string
 *                 format: uuid
 *               gramPanchayatId:
 *                 type: string
 *                 format: uuid
 *               villageIds:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: uuid
 *               status:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: SPOC updated successfully
 *       400:
 *         description: Validation error, invalid id, duplicate username/email, or invalid villages
 *       404:
 *         description: SPOC or area not found
 */
spocRouter.put('/update/:id', Auth, updateSpoc);

/**
 * @swagger
 * /api/spoc/delete/{id}:
 *   delete:
 *     summary: Delete a SPOC (soft delete)
 *     tags: [SPOC]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: SPOC deleted successfully
 *       400:
 *         description: Invalid SPOC id
 *       404:
 *         description: SPOC not found
 */
spocRouter.delete('/delete/:id', Auth, deleteSpoc);

export default spocRouter;