import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { DataTypes, Sequelize } from "sequelize";

export const ROLES = Object.freeze(["student", "admin"]);
export const ENROLLMENT_STATUSES = Object.freeze(["active", "waitlisted", "cancelled"]);

function defineModels(sequelize) {
  const User = sequelize.define("User", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    email: { type: DataTypes.STRING(254), allowNull: false, unique: true },
    fullName: { type: DataTypes.STRING(120), allowNull: false },
    role: { type: DataTypes.STRING(16), allowNull: false, validate: { isIn: [ROLES] } },
    passwordSalt: { type: DataTypes.STRING(64), allowNull: false },
    passwordHash: { type: DataTypes.STRING(128), allowNull: false },
  }, { updatedAt: false });

  const Token = sequelize.define("Token", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    tokenHash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
    revokedAt: { type: DataTypes.DATE, allowNull: true },
  }, { timestamps: false });

  const Course = sequelize.define("Course", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    code: { type: DataTypes.STRING(16), allowNull: false, unique: true },
    title: { type: DataTypes.STRING(160), allowNull: false },
    department: { type: DataTypes.STRING(80), allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: false, defaultValue: "" },
    credits: { type: DataTypes.INTEGER, allowNull: false, validate: { min: 1, max: 10 } },
    capacity: { type: DataTypes.INTEGER, allowNull: false, validate: { min: 0, max: 1000 } },
    activeCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    enrollmentOpensAt: { type: DataTypes.DATE, allowNull: false },
    enrollmentClosesAt: { type: DataTypes.DATE, allowNull: false },
  });

  const Enrollment = sequelize.define("Enrollment", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    status: { type: DataTypes.STRING(16), allowNull: false, validate: { isIn: [ENROLLMENT_STATUSES] } },
    statusChangedAt: { type: DataTypes.DATE, allowNull: false },
  }, { updatedAt: false });

  const Notification = sequelize.define("Notification", {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    type: { type: DataTypes.STRING(32), allowNull: false },
    idempotencyKey: { type: DataTypes.STRING(80), allowNull: false, unique: true },
    status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: "pending" },
    attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    lastError: { type: DataTypes.STRING(200), allowNull: true },
  });

  Token.belongsTo(User, { foreignKey: { name: "userId", allowNull: false }, onDelete: "CASCADE" });
  User.hasMany(Enrollment, { as: "enrollments", foreignKey: { name: "studentId", allowNull: false }, onDelete: "CASCADE" });
  Enrollment.belongsTo(User, { as: "student", foreignKey: { name: "studentId", allowNull: false } });
  Course.hasMany(Enrollment, { as: "enrollments", foreignKey: { name: "courseId", allowNull: false }, onDelete: "CASCADE" });
  Enrollment.belongsTo(Course, { as: "course", foreignKey: { name: "courseId", allowNull: false } });
  Notification.belongsTo(Enrollment, { as: "enrollment", foreignKey: { name: "enrollmentId", allowNull: false }, onDelete: "CASCADE" });
  Notification.belongsTo(User, { as: "recipient", foreignKey: { name: "userId", allowNull: false }, onDelete: "CASCADE" });

  return { User, Token, Course, Enrollment, Notification };
}

const integritySql = [
  `CREATE UNIQUE INDEX IF NOT EXISTS enrollments_one_open_per_student
     ON Enrollments (studentId, courseId) WHERE status IN ('active', 'waitlisted')`,
  `CREATE TRIGGER IF NOT EXISTS courses_counter_guard_update
     BEFORE UPDATE ON Courses
     WHEN NEW.activeCount < 0 OR NEW.activeCount > NEW.capacity
     BEGIN SELECT RAISE(ABORT, 'capacity_invariant_violated'); END`,
  `CREATE TRIGGER IF NOT EXISTS courses_window_guard_insert
     BEFORE INSERT ON Courses
     WHEN NEW.enrollmentClosesAt <= NEW.enrollmentOpensAt OR NEW.activeCount <> 0
     BEGIN SELECT RAISE(ABORT, 'course_invalid'); END`,
  `CREATE TRIGGER IF NOT EXISTS enrollments_active_guard_insert
     BEFORE INSERT ON Enrollments
     WHEN NEW.status = 'active' AND
       (SELECT COUNT(*) FROM Enrollments WHERE courseId = NEW.courseId AND status = 'active')
         >= (SELECT capacity FROM Courses WHERE id = NEW.courseId)
     BEGIN SELECT RAISE(ABORT, 'capacity_invariant_violated'); END`,
  `CREATE TRIGGER IF NOT EXISTS enrollments_active_guard_update
     BEFORE UPDATE OF status ON Enrollments
     WHEN NEW.status = 'active' AND OLD.status <> 'active' AND
       (SELECT COUNT(*) FROM Enrollments WHERE courseId = NEW.courseId AND status = 'active')
         >= (SELECT capacity FROM Courses WHERE id = NEW.courseId)
     BEGIN SELECT RAISE(ABORT, 'capacity_invariant_violated'); END`,
];

const performanceSql = [
  "PRAGMA journal_mode = WAL",
  "PRAGMA synchronous = NORMAL",
  "CREATE INDEX IF NOT EXISTS courses_department_title ON Courses (department, title)",
  "CREATE INDEX IF NOT EXISTS courses_title ON Courses (title)",
  "CREATE INDEX IF NOT EXISTS enrollments_course_status ON Enrollments (courseId, status, id)",
  "CREATE INDEX IF NOT EXISTS enrollments_student_status ON Enrollments (studentId, status)",
  "CREATE INDEX IF NOT EXISTS tokens_user ON Tokens (userId)",
];

export async function createDatabase({ storage, optimized = true, logging = false } = {}) {
  if (!storage) throw new TypeError("storage is required");
  if (storage !== ":memory:") await mkdir(dirname(storage), { recursive: true });
  const sequelize = new Sequelize({ dialect: "sqlite", storage, logging });
  const models = defineModels(sequelize);

  let tail = Promise.resolve();
  function serializeWrite(work) {
    const run = tail.then(work, work);
    tail = run.catch(() => {});
    return run;
  }

  try {
    await sequelize.sync();
    for (const statement of integritySql) await sequelize.query(statement);
    if (optimized) {
      for (const statement of performanceSql) await sequelize.query(statement);
    }
  } catch (error) {
    await sequelize.close();
    throw error;
  }

  return { sequelize, ...models, serializeWrite, close: () => sequelize.close() };
}
