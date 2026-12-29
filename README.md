# POS System — Backend

API REST para un sistema de punto de venta (POS) construida con **NestJS**, **TypeORM** y **PostgreSQL**. Permite gestionar categorías, productos con control de inventario y registrar ventas (transacciones) que descuentan stock de forma atómica.

> Estado: en desarrollo. Categorías, productos, transacciones y cupones de descuento están implementados (ver pendientes en [Roadmap](#roadmap)).

## Tabla de contenidos

- [Stack](#stack)
- [Requisitos](#requisitos)
- [Instalación](#instalación)
- [Variables de entorno](#variables-de-entorno)
- [Scripts](#scripts)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Modelo de datos](#modelo-de-datos)
- [API](#api)
  - [Formato de respuesta](#formato-de-respuesta)
  - [Categorías](#categorías)
  - [Productos](#productos)
  - [Transacciones](#transacciones)
  - [Cupones](#cupones)
  - [Errores](#errores)
- [Tests](#tests)
- [Roadmap](#roadmap)

## Stack

| Capa          | Tecnología                                  |
| ------------- | ------------------------------------------- |
| Runtime       | Node.js 22+ (ES Modules)                    |
| Framework     | NestJS 12                                   |
| ORM           | TypeORM 1.x                                 |
| Base de datos | PostgreSQL                                  |
| Validación    | class-validator + class-transformer         |
| Tests         | Vitest + Supertest                          |
| Lint / format | oxlint + Prettier                           |
| Gestor        | pnpm                                        |

## Requisitos

- Node.js 22 o superior
- pnpm
- Una base de datos PostgreSQL **con SSL habilitado** (por ejemplo Supabase o Neon). La conexión está configurada con `ssl: true`, así que un Postgres local sin SSL rechazará la conexión.

## Instalación

```bash
git clone https://github.com/HeymerDev/pos-system-backend.git
cd pos-system-backend
pnpm install
```

Crea un archivo `.env` en la raíz (ver siguiente sección) y levanta el servidor:

```bash
pnpm run start:dev
```

La API queda disponible en `http://localhost:4000`.

## Variables de entorno

| Variable       | Requerida | Default | Descripción                                                   |
| -------------- | --------- | ------- | ------------------------------------------------------------- |
| `DATABASE_URL` | Sí        | —       | Cadena de conexión de PostgreSQL                              |
| `PORT`         | No        | `4000`  | Puerto HTTP del servidor                                      |

Ejemplo de `.env`:

```env
DATABASE_URL=postgresql://usuario:password@host:5432/pos_db
PORT=4000
```

> **Importante:** TypeORM está configurado con `synchronize: true`, por lo que crea y modifica las tablas automáticamente a partir de las entidades. Es cómodo en desarrollo, pero **no debe usarse contra una base de datos de producción** (puede borrar columnas y datos).

## Scripts

| Comando                | Descripción                                    |
| ---------------------- | ---------------------------------------------- |
| `pnpm run start:dev`   | Servidor en modo watch                         |
| `pnpm run start:debug` | Servidor en modo debug + watch                 |
| `pnpm run build`       | Compila a `dist/`                              |
| `pnpm run start:prod`  | Ejecuta la versión compilada (`dist/main`)     |
| `pnpm run lint`        | Lint con oxlint                                |
| `pnpm run format`      | Formatea con Prettier                          |
| `pnpm run test`        | Tests unitarios                                |
| `pnpm run test:watch`  | Tests unitarios en modo watch                  |
| `pnpm run test:cov`    | Tests con reporte de cobertura                 |
| `pnpm run test:e2e`    | Tests end-to-end (requieren base de datos)     |

## Estructura del proyecto

```
src/
├── main.ts                      # Bootstrap + ValidationPipe global (whitelist)
├── app.module.ts                # Módulo raíz: Config, TypeORM y módulos de dominio
├── config/
│   └── typeorm.config.ts        # Conexión a PostgreSQL
├── common/
│   ├── filters/
│   │   └── database-exception/  # Traduce errores de PostgreSQL a 400/409
│   ├── decorators/
│   │   └── response-message/    # @ResponseMessage(): mensaje de la respuesta
│   ├── interceptors/
│   │   └── response/            # Envoltorio { status, message, data } + PaginatedResult
│   └── pipes/
│       └── id-validation-pipe/  # Valida que los :id sean enteros
├── categories/                  # CRUD de categorías
├── products/                    # CRUD de productos + filtro y paginación
├── transactions/                # Ventas y detalle de cada venta
└── coupons/                     # Cupones de descuento
test/
└── app.e2e-spec.ts
```

Cada módulo de dominio sigue la estructura estándar de Nest: `*.module.ts`, `*.controller.ts`, `*.service.ts`, `dto/` y `entities/`.

## Modelo de datos

```mermaid
erDiagram
    CATEGORY ||--o{ PRODUCT : "tiene"
    PRODUCT ||--o{ TRANSACTION_CONTENT : "se vende en"
    TRANSACTION ||--|{ TRANSACTION_CONTENT : "contiene"

    CATEGORY {
        int id PK
        varchar(55) name
        timestamp deletedAt "borrado lógico"
    }
    PRODUCT {
        int id PK
        varchar(100) name
        varchar(255) image_url "default: default.svg"
        decimal(10_2) price
        int stock "default: 0"
        int categoryId FK
        timestamp deletedAt "borrado lógico"
    }
    TRANSACTION {
        int id PK
        decimal(10_2) total "con el descuento aplicado"
        varchar(30) coupon "código usado, opcional"
        int discountPercentage "default: 0"
        decimal(10_2) discount "default: 0"
        timestamp transactionDate "default: now"
        timestamp deletedAt "venta anulada"
    }
    TRANSACTION_CONTENT {
        int id PK
        int quantity
        decimal(10_2) price
        int productId FK
        int transactionId FK
    }
    COUPON {
        int id PK
        varchar(30) name
        int percentage
        date expirationDate
        timestamp deletedAt "borrado lógico"
    }
```

## API

Base URL: `http://localhost:4000`

Todas las peticiones con cuerpo usan `Content-Type: application/json`. El `ValidationPipe` global tiene `whitelist: true`, así que cualquier propiedad que no esté definida en el DTO se descarta silenciosamente.

### Formato de respuesta

Todas las respuestas exitosas usan el mismo envoltorio, aplicado por un interceptor global (`ResponseInterceptor`):

```json
{
  "status": "success",
  "message": "Product created successfully",
  "data": {}
}
```

| Campo     | Cuándo aparece                                                                 |
| --------- | ------------------------------------------------------------------------------ |
| `status`  | Siempre (`"success"`)                                                          |
| `message` | Solo en endpoints que crean, actualizan, eliminan o registran algo             |
| `data`    | Siempre, excepto en los `DELETE`, que no devuelven contenido                   |
| `total`   | Solo en listados paginados (`GET /products`): total de registros sin paginar   |

Los controllers solo devuelven el resultado del servicio; el mensaje se declara con el decorador `@ResponseMessage('...')` y los listados paginados devuelven un `PaginatedResult`.

Las respuestas de error mantienen el formato de NestJS (ver [Errores](#errores)).

### Categorías

| Método   | Ruta              | Descripción                  |
| -------- | ----------------- | ---------------------------- |
| `POST`   | `/categories`     | Crear categoría              |
| `GET`    | `/categories`     | Listar categorías            |
| `GET`    | `/categories/:id` | Obtener una categoría        |
| `PATCH`  | `/categories/:id` | Actualizar nombre            |
| `DELETE` | `/categories/:id` | Eliminar categoría           |

**Eliminar:** es un borrado lógico (se marca `deletedAt` y deja de aparecer en la API). Si la categoría todavía tiene productos activos responde `409` y no se elimina; hay que mover o eliminar esos productos primero.

**Crear / actualizar**

```json
{ "name": "Bebidas" }
```

| Campo  | Tipo   | Reglas                  |
| ------ | ------ | ----------------------- |
| `name` | string | Requerido, no vacío, único entre las categorías activas (`409` si ya existe) |

**Respuesta de `POST /categories`** (`201`)

```json
{
  "status": "success",
  "message": "Category created successfully",
  "data": { "id": 1, "name": "Bebidas" }
}
```

**Respuesta de `GET /categories`** (`200`)

```json
{
  "status": "success",
  "data": [{ "id": 1, "name": "Bebidas" }]
}
```

### Productos

| Método   | Ruta            | Descripción                                  |
| -------- | --------------- | -------------------------------------------- |
| `POST`   | `/products`     | Crear producto                               |
| `GET`    | `/products`     | Listar productos (filtro + paginación)       |
| `GET`    | `/products/:id` | Obtener un producto con su categoría         |
| `PATCH`  | `/products/:id` | Actualizar producto (campos parciales)       |
| `DELETE` | `/products/:id` | Eliminar producto                            |

**Eliminar:** es un borrado lógico. El producto deja de aparecer en los listados y ya no se puede vender, pero la fila se conserva para no romper el historial de ventas que lo referencia.

**Crear producto**

```json
{
  "name": "Coca-Cola 600ml",
  "image_url": "coca-cola.png",
  "price": 18.5,
  "stock": 40,
  "categoryId": 1
}
```

| Campo        | Tipo   | Reglas                                           |
| ------------ | ------ | ------------------------------------------------ |
| `name`       | string | Requerido                                        |
| `image_url`  | string | Opcional (default `default.svg`)                 |
| `price`      | number | Requerido, positivo, máx. 2 decimales            |
| `stock`      | number | Requerido, entero, mínimo 0                      |
| `categoryId` | number | Requerido, entero, la categoría debe existir     |

En `PATCH` todos los campos son opcionales; si se envía `categoryId`, se valida que la categoría exista.

**Listar con filtros** — `GET /products?category_id=1&total=10&offset=0`

| Query param   | Default | Reglas             | Descripción                         |
| ------------- | ------- | ------------------ | ----------------------------------- |
| `category_id` | —       | Entero, mínimo 1   | Filtra por categoría                |
| `total`       | `10`    | Entero, de 1 a 100 | Cantidad de resultados (`take`)     |
| `offset`      | `0`     | Entero, mínimo 0   | Resultados a saltar (`skip`)        |

Si un valor no cumple las reglas, la API responde `400`.

Los productos se ordenan por `id` descendente.

```json
{
  "status": "success",
  "data": [
    {
      "id": 3,
      "name": "Coca-Cola 600ml",
      "image_url": "coca-cola.png",
      "price": "18.50",
      "stock": 40,
      "category": { "id": 1, "name": "Bebidas" }
    }
  ],
  "total": 1
}
```

> `price` llega como string porque PostgreSQL devuelve los `decimal` como texto para no perder precisión.

### Transacciones

| Método   | Ruta                | Estado            |
| -------- | ------------------- | ----------------- |
| `POST`   | `/transactions`     | Implementado      |
| `GET`    | `/transactions`     | Implementado      |
| `GET`    | `/transactions/:id` | Implementado      |
| `PATCH`  | `/transactions/:id` | Implementado      |
| `DELETE` | `/transactions/:id` | Implementado      |

**Registrar una venta**

```json
{
  "total": 55.5,
  "coupon": "VERANO10",
  "contents": [
    { "productId": 3, "quantity": 2, "price": 18.5 },
    { "productId": 7, "quantity": 1, "price": 18.5 }
  ]
}
```

| Campo                  | Tipo   | Reglas                         |
| ---------------------- | ------ | ------------------------------ |
| `total`                | number | Requerido                      |
| `coupon`               | string | Opcional, código de un cupón vigente (ver [Cupones](#cupones)) |
| `contents`             | array  | Requerido, al menos un ítem    |
| `contents[].productId` | number | Requerido, entero              |
| `contents[].quantity`  | number | Requerido, entero              |
| `contents[].price`     | number | Requerido                      |

La venta se ejecuta dentro de una **transacción de base de datos**: por cada ítem se verifica que el producto exista y tenga stock suficiente, se descuenta el stock y se guarda el detalle. Si algún ítem falla, se revierte todo.

```json
{
  "status": "success",
  "message": "Transaction created successfully"
}
```

**Listar ventas** — `GET /transactions?transactionDate=2026-10-14`

`transactionDate` es opcional (formato `YYYY-MM-DD`) y filtra las ventas de ese día. Sin él, devuelve todas.

**Consultar una venta** — `GET /transactions/:id`

Devuelve la venta con sus productos. Los productos que se eliminaron después de la venta también aparecen, para conservar el historial. Si la venta no existe responde `404`.

```json
{
  "status": "success",
  "data": {
    "id": 12,
    "total": "18.00",
    "coupon": "VERANO10",
    "discountPercentage": 10,
    "discount": "2.00",
    "transactionDate": "2026-10-14T08:07:53.296Z",
    "contents": [
      {
        "id": 15,
        "quantity": 2,
        "price": "10.00",
        "product": { "id": 10, "name": "Coca-Cola 600ml", "image_url": "default.svg", "price": "10.00", "stock": 3 }
      }
    ]
  }
}
```

**Corregir una venta** — `PATCH /transactions/:id`

Recibe la lista completa de productos que debe quedar en la venta (mismo formato que `contents` al registrarla) y reemplaza la anterior:

```json
{
  "contents": [
    { "productId": 3, "quantity": 1, "price": 18.5 }
  ]
}
```

- El stock se ajusta solo por la diferencia: si un producto pasa de 2 a 5 unidades se descuentan 3; si se quita de la venta, se devuelven sus unidades (aunque el producto se haya eliminado después).
- Si algún producto no tiene stock suficiente, no existe o fue eliminado, responde `400`/`404` y la venta queda como estaba.
- El total se recalcula con el mismo porcentaje de descuento de la venta original; el cupón no se puede cambiar. Sin `contents` en el body, la venta no cambia.
- Responde la venta actualizada con el mensaje `"Transaction updated successfully"`.

**Anular una venta** — `DELETE /transactions/:id`

- Devuelve al stock todas las unidades de la venta, incluso de productos eliminados después.
- Es un borrado lógico: la venta y sus líneas se conservan como historial, pero dejan de aparecer en `GET /transactions`, `GET /transactions/:id` y ya no se pueden corregir ni anular otra vez (`404`).
- Responde `"Transaction deleted successfully"`.

### Cupones

| Método   | Ruta                      | Descripción                                   |
| -------- | ------------------------- | --------------------------------------------- |
| `POST`   | `/coupons`                | Crear cupón                                   |
| `GET`    | `/coupons`                | Listar cupones                                |
| `GET`    | `/coupons/:id`            | Obtener un cupón                              |
| `GET`    | `/coupons/validate/:name` | Comprobar si un código se puede usar hoy      |
| `PATCH`  | `/coupons/:id`            | Actualizar cupón (campos parciales)           |
| `DELETE` | `/coupons/:id`            | Eliminar cupón (borrado lógico)               |

```json
{ "name": "VERANO10", "percentage": 10, "expirationDate": "2026-12-31" }
```

| Campo            | Tipo   | Reglas                                                                 |
| ---------------- | ------ | ---------------------------------------------------------------------- |
| `name`           | string | Letras, números, `-` y `_`, máx. 30. Se guarda en mayúsculas y es único entre los cupones activos |
| `percentage`     | number | Entero de 1 a 100                                                      |
| `expirationDate` | string | `YYYY-MM-DD`. Es el último día en que se puede usar                     |

- El código no distingue mayúsculas. Si no existe responde `404` y si venció `400`; en ambos casos la venta no se registra.
- La venta guarda una copia del código, el porcentaje y el monto descontado (`discount`): editar o eliminar un cupón no cambia ventas anteriores.
- El vencimiento se compara con la fecha del servidor.

### Errores

Los errores siguen el formato estándar de NestJS:

```json
{
  "message": ["Category with ID 99 not found"],
  "error": "Not Found",
  "statusCode": 404
}
```

| Código | Cuándo ocurre                                                              |
| ------ | -------------------------------------------------------------------------- |
| `400`  | Body o query inválidos, `:id` no numérico, stock insuficiente, cupón vencido, número fuera del rango de la columna |
| `404`  | Categoría, producto, venta o cupón no encontrado (o eliminado)             |
| `409`  | Eliminar una categoría con productos activos, o crear/renombrar una categoría o un cupón con un nombre que ya existe |
| `500`  | Error no controlado                                                        |

Los errores de PostgreSQL más comunes los traduce un filtro global (`DatabaseExceptionFilter`) a este mismo formato: valor duplicado → `409`, registro en uso → `409`, referencia inexistente o número fuera de rango → `400`. Cualquier otro error de base de datos sigue respondiendo `500`.

## Tests

```bash
# unitarios
pnpm run test

# end-to-end (usa la base de datos de DATABASE_URL)
pnpm run test:e2e

# cobertura
pnpm run test:cov
```

> Los specs actuales son los generados por el CLI de Nest y todavía no mockean los repositorios de TypeORM, por lo que la mayoría falla al resolver dependencias.

## Roadmap

- [x] Listar y consultar transacciones (`GET /transactions`, `GET /transactions/:id`)
- [x] Anular una venta y devolver el stock
- [x] Cupones de descuento
- [ ] Calcular precio y total de la venta en el servidor
- [ ] Mocks de repositorios en los tests unitarios
- [ ] Migraciones de TypeORM en lugar de `synchronize`
- [ ] Documentación interactiva con Swagger (`@nestjs/swagger`)

## Licencia

UNLICENSED — uso privado.
