import "reflect-metadata";
import express, { Request, Response, NextFunction } from "express";
import { Pool } from "pg";
import swaggerUi from "swagger-ui-express";
import swaggerJsdoc from "swagger-jsdoc";
import path from "path";

const app = express();
app.use(express.json());

const PORT = 3000;

// ============================
// ===== Conexión PostgreSQL ===
// ============================
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// ============================
// ===== Middleware Auth ======
// ============================
const basicAuth = (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Basic ")) {
    res.setHeader("WWW-Authenticate", 'Basic realm="Config API"');
    return res.status(401).json({ error: "Autenticación requerida" });
  }

  const base64Credentials = authHeader.split(" ")[1];
  const credentials = Buffer.from(base64Credentials, "base64").toString("ascii");
  const [username, password] = credentials.split(":");

  if (username === "admin" && password === "admin123") {
    return next();
  } else {
    return res.status(403).json({ error: "Credenciales incorrectas" });
  }
};

// ============================
// ======== ENDPOINTS =========
// ============================

/**
 * @swagger
 * /status:
 *   get:
 *     summary: Verifica que el servidor está activo
 *     responses:
 *       200:
 *         description: Servidor activo
 *         content:
 *           application/json:
 *             example:
 *               pong: true
 */
app.get("/status", (_req: Request, res: Response) => {
  res.json({ pong: true });
});

// Aplica auth a todos los endpoints que empiecen con /enviroments
app.use("/enviroments", basicAuth);

/**
 * @swagger
 * /enviroments:
 *   get:
 *     summary: Lista todos los entornos con paginación
 *     security:
 *       - basicAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *         description: Número de página
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *         description: Cantidad de resultados por página
 *     responses:
 *       200:
 *         description: Lista de entornos
 */
app.get("/enviroments", async (req: Request, res: Response) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 10;
  const offset = (page - 1) * limit;

  try {
    const countResult = await pool.query("SELECT COUNT(*) FROM enviroments");
    const total = parseInt(countResult.rows[0].count);

    const result = await pool.query(
      "SELECT * FROM enviroments ORDER BY created_at LIMIT $1 OFFSET $2",
      [limit, offset]
    );

    const next = offset + limit < total ? `/enviroments?page=${page + 1}&limit=${limit}` : null;
    const previous = page > 1 ? `/enviroments?page=${page - 1}&limit=${limit}` : null;

    res.json({
      count: total,
      next,
      previous,
      results: result.rows,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error listando entornos" });
  }
});

/**
 * @swagger
 * /enviroments:
 *   post:
 *     summary: Crea un nuevo entorno
 *     security:
 *       - basicAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               description:
 *                 type: string
 *     responses:
 *       201:
 *         description: Entorno creado
 */
app.post("/enviroments", async (req: Request, res: Response) => {
  const { name, description } = req.body;
  try {
    const result = await pool.query(
      "INSERT INTO enviroments(name, description, created_at, updated_at) VALUES($1, $2, NOW(), NOW()) RETURNING *",
      [name, description]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error creando entorno" });
  }
});

/**
 * @swagger
 * /enviroments/{env_name}:
 *   get:
 *     summary: Obtiene un entorno por nombre
 *     security:
 *       - basicAuth: []
 *     parameters:
 *       - in: path
 *         name: env_name
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Entorno encontrado
 *       404:
 *         description: Entorno no encontrado
 */
app.get("/enviroments/:env_name", async (req: Request, res: Response) => {
  const { env_name } = req.params;
  try {
    const result = await pool.query("SELECT * FROM enviroments WHERE name=$1", [env_name]);
    if (result.rows.length === 0) return res.status(404).json({ error: "Entorno no encontrado" });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error obteniendo entorno" });
  }
});

/**
 * @swagger
 * /enviroments/{env_name}/variables:
 *   get:
 *     summary: Lista todas las variables de un entorno
 *     security:
 *       - basicAuth: []
 *     parameters:
 *       - in: path
 *         name: env_name
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Lista de variables
 */
app.get("/enviroments/:env_name/variables", async (req: Request, res: Response) => {
  const { env_name } = req.params;
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 10;
  const offset = (page - 1) * limit;

  try {
    const countResult = await pool.query("SELECT COUNT(*) FROM variables WHERE env_name=$1", [env_name]);
    const total = parseInt(countResult.rows[0].count);

    const result = await pool.query(
      "SELECT * FROM variables WHERE env_name=$1 ORDER BY created_at LIMIT $2 OFFSET $3",
      [env_name, limit, offset]
    );

    const next = offset + limit < total ? `/enviroments/${env_name}/variables?page=${page + 1}&limit=${limit}` : null;
    const previous = page > 1 ? `/enviroments/${env_name}/variables?page=${page - 1}&limit=${limit}` : null;

    res.json({ count: total, next, previous, results: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error listando variables" });
  }
});

/**
 * @swagger
 * /enviroments/{env_name}/variables:
 *   post:
 *     summary: Crea una variable en un entorno
 *     security:
 *       - basicAuth: []
 *     parameters:
 *       - in: path
 *         name: env_name
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               value:
 *                 type: string
 *               description:
 *                 type: string
 *               is_sensitive:
 *                 type: boolean
 *     responses:
 *       201:
 *         description: Variable creada
 */
app.post("/enviroments/:env_name/variables", async (req: Request, res: Response) => {
  const { env_name } = req.params;
  const { name, value, description, is_sensitive } = req.body;
  try {
    const result = await pool.query(
      "INSERT INTO variables(name, value, description, is_sensitive, env_name, created_at, updated_at) VALUES($1,$2,$3,$4,$5,NOW(),NOW()) RETURNING *",
      [name, value, description, is_sensitive || false, env_name]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error creando variable" });
  }
});

// ============================
// ===== Swagger Config =======
// ============================
const swaggerOptions = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Config API",
      version: "1.0.0",
      description: "API para gestionar entornos y variables de configuración",
    },
    servers: [{ url: "http://localhost:3000" }],
    components: {
      securitySchemes: {
        basicAuth: { type: "http", scheme: "basic" }
      }
    }
  },
  // 👇 importante: incluye todos los .ts dentro de src
  apis: [path.join(__dirname, "**/*.ts")],
};

const swaggerSpec = swaggerJsdoc(swaggerOptions);
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// ============================
// ======== SERVIDOR ==========
// ============================
app.listen(PORT, "0.0.0.0", () => {
  console.log(`✅ Servidor corriendo en http://localhost:${PORT}`);
});

// Test conexión DB
pool.query("SELECT NOW()", (err: Error, result: any) => {
  if (err) console.error("❌ Error conectando a la DB:", err);
  else console.log("✅ DB connected:", result.rows);
});
