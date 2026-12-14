import swaggerJSDoc from 'swagger-jsdoc';

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: "Gram Panchayat API",
      version: "1.0.0",
      description: "API documentation for Gram Panchayat",
    },
    servers: [
      { url: "http://localhost:7707", description: "Local Server" },
      { url: "http://38.159.123.70:7707", description: "Production Server" }
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },
    },
    security: [
      {
        bearerAuth: [],
      },
    ],
  },
  apis: ['./routes/!(spocRoutes).js'],
};

export const swaggerSpec = swaggerJSDoc(options);