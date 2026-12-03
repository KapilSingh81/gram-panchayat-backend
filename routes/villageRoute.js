import express from 'express';
import { getVillageData, createVillage, updateVillage, deleteVillage } from '../controller/villageController.js';
import Auth from '../middleware/authMiddleware.js';

const villageRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: Village
 *   description: Village master APIs (block or gram panchayat wise)
 */

/**
 * @swagger
 * /api/village/create:
 *   post:
 *     summary: Create a village (under a block or gram panchayat; at least one is required)
 *     tags: [Village]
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
 *                 description: Required if gramPanchayatId is not provided
 *               gramPanchayatId:
 *                 type: string
 *                 format: uuid
 *                 description: Required if blockId is not provided
 *               name:
 *                 type: string
 *                 example: Shela
 *               femalePopulation:
 *                 type: integer
 *                 example: 1200
 *               malePopulation:
 *                 type: integer
 *                 example: 1300
 *               area:
 *                 type: number
 *                 description: Area of the village
 *                 example: 15.5
 *               totalHospital:
 *                 type: integer
 *                 example: 2
 *               totalSchool:
 *                 type: integer
 *                 description: Must be >= primarySchool + secondarySchool
 *                 example: 4
 *               primarySchool:
 *                 type: integer
 *                 example: 2
 *               secondarySchool:
 *                 type: integer
 *                 example: 2
 *               totalRoads:
 *                 type: integer
 *                 example: 5
 *               totalShops:
 *                 type: integer
 *                 example: 12
 *               crops:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: [Wheat, Rice, Sugarcane]
 *               diseases:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: [Dengue, Malaria]
 *               status:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       201:
 *         description: Village created successfully
 *       400:
 *         description: Validation error or village already exists
 *       404:
 *         description: Block or gram panchayat not found
 */
villageRouter.post('/create', Auth, createVillage);

/**
 * @swagger
 * /api/village/list:
 *   get:
 *     summary: Get villages (optionally filtered by blockId or gramPanchayatId)
 *     tags: [Village]
 *     parameters:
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
 *     responses:
 *       200:
 *         description: List of villages
 *       400:
 *         description: Invalid block or gram panchayat id
 */
villageRouter.get('/list', Auth, getVillageData);

/**
 * @swagger
 * /api/village/update/{id}:
 *   put:
 *     summary: Update a village
 *     tags: [Village]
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
 *               gramPanchayatId:
 *                 type: string
 *                 format: uuid
 *               name:
 *                 type: string
 *                 example: Shela
 *               femalePopulation:
 *                 type: integer
 *               malePopulation:
 *                 type: integer
 *               area:
 *                 type: number
 *               totalHospital:
 *                 type: integer
 *               totalSchool:
 *                 type: integer
 *                 description: Must be >= primarySchool + secondarySchool
 *               primarySchool:
 *                 type: integer
 *               secondarySchool:
 *                 type: integer
 *               totalRoads:
 *                 type: integer
 *               totalShops:
 *                 type: integer
 *               crops:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: [Wheat, Rice]
 *               diseases:
 *                 type: array
 *                 items:
 *                   type: string
 *                 example: [Dengue]
 *               status:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Village updated successfully
 *       400:
 *         description: Validation error, invalid id, or duplicate village
 *       404:
 *         description: Village, block or gram panchayat not found
 */
villageRouter.put('/update/:id', Auth, updateVillage);

/**
 * @swagger
 * /api/village/delete/{id}:
 *   delete:
 *     summary: Delete a village (soft delete)
 *     tags: [Village]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Village deleted successfully
 *       400:
 *         description: Invalid village id
 *       404:
 *         description: Village not found
 */
villageRouter.delete('/delete/:id', Auth, deleteVillage);

export default villageRouter;