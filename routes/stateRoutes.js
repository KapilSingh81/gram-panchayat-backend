import express from 'express';
import { getStateData, createState, updateState, deleteState } from '../controller/stateController.js';
import Auth from '../middleware/authMiddleware.js';

const stateRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: State
 *   description: State master APIs (country wise)
 */

/**
 * @swagger
 * /api/state/create:
 *   post:
 *     summary: Create a state
 *     tags: [State]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [countryId, stateName]
 *             properties:
 *               countryId:
 *                 type: string
 *                 format: uuid
 *               stateName:
 *                 type: string
 *                 example: Gujarat
 *               status:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       201:
 *         description: State created successfully
 *       400:
 *         description: Validation error or state already exists
 *       404:
 *         description: Country not found
 */
stateRouter.post('/create', Auth, createState);

/**
 * @swagger
 * /api/state/list:
 *   get:
 *     summary: Get states (optionally of one country)
 *     tags: [State]
 *     parameters:
 *       - in: query
 *         name: countryId
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: List of states
 *       400:
 *         description: Invalid country id
 */
stateRouter.get('/list', Auth, getStateData);

/**
 * @swagger
 * /api/state/update/{id}:
 *   put:
 *     summary: Update a state
 *     tags: [State]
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
 *             required: [stateName]
 *             properties:
 *               countryId:
 *                 type: string
 *                 format: uuid
 *               stateName:
 *                 type: string
 *                 example: Gujarat
 *               status:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: State updated successfully
 *       400:
 *         description: Validation error or duplicate state
 *       404:
 *         description: State or country not found
 */
stateRouter.put('/update/:id', Auth, updateState);

/**
 * @swagger
 * /api/state/delete/{id}:
 *   delete:
 *     summary: Delete a state (soft delete)
 *     tags: [State]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: State deleted successfully
 *       404:
 *         description: State not found
 */
stateRouter.delete('/delete/:id', Auth, deleteState);

export default stateRouter;