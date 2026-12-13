import bcrypt from "bcryptjs";
import { db } from "./db";

const [email, password, name = "DSA Agent"] = process.argv.slice(2);
if (!email || !password) {
  console.error("Usage: npm run create-agent -- <email> <password> [name]");
  process.exit(1);
}
const passwordHash = await bcrypt.hash(password, 10);
const agent = await db.agent.upsert({
  where: { email },
  update: { passwordHash, name },
  create: { email, passwordHash, name },
});
console.log("Agent ready:", agent.email);
await db.$disconnect();
