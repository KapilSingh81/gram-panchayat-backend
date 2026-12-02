import express from 'express';
import { getRoleData, createRole, updateRole, deleteRole } from '../controller/roleController.js';
import Auth from '../middleware/authMiddleware.js';

const roleRouter = express.Router();

/**
 * @swagger
 * tags:
 *   name: Role
 *   description: Role master APIs
 */

/**
 * @swagger
 * /api/role/create:
 *   post:
 *     summary: Create a role
 *     tags: [Role]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name:
 *                 type: string
 *                 maxLength: 100
 *                 example: Admin
 *               status:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       201:
 *         description: Role created successfully
 *       400:
 *         description: Validation error or role already exists
 */
roleRouter.post('/create', Auth, createRole);

/**
 * @swagger
 * /api/role/list:
 *   get:
 *     summary: Get all roles
 *     tags: [Role]
 *     responses:
 *       200:
 *         description: List of roles
 */
roleRouter.get('/list', Auth, getRoleData);

/**
 * @swagger
 * /api/role/update/{id}:
 *   put:
 *     summary: Update a role
 *     tags: [Role]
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
 *               name:
 *                 type: string
 *                 maxLength: 100
 *                 example: Manager
 *               status:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Role updated successfully
 *       400:
 *         description: Validation error or duplicate role
 *       404:
 *         description: Role not found
 */
roleRouter.put('/update/:id', Auth, updateRole);

/**
 * @swagger
 * /api/role/delete/{id}:
 *   delete:
 *     summary: Delete a role (soft delete)
 *     tags: [Role]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Role deleted successfully
 *       404:
 *         description: Role not found
 */
roleRouter.delete('/delete/:id', Auth, deleteRole);

export default roleRouter;