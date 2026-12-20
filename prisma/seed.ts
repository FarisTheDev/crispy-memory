import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import "dotenv/config";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to run the seed script");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

/**
 * ToonsWorld seed.
 * 1. Wipes every existing account (and everything that hangs off an account)
 *    so the database starts clean — the Owner is then re-created first.
 * 2. Creates the OWNER account: faris@gmail.com / faris / farisop007
 */
async function main() {
  console.log("→ clearing existing accounts …");

  // Order matters only for readability; every relation cascades from User.
  await prisma.notification.deleteMany();
  await prisma.groupMessage.deleteMany();
  await prisma.groupMember.deleteMany();
  await prisma.group.deleteMany();
  await prisma.message.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.friendRequest.deleteMany();
  await prisma.watchEntry.deleteMany();
  await prisma.session.deleteMany();
  await prisma.user.deleteMany();

  console.log("→ creating owner account …");

  const passwordHash = await bcrypt.hash("farisop007", 12);

  const owner = await prisma.user.create({
    data: {
      email: "faris@gmail.com",
      username: "faris",
      displayName: "Faris </>",
      passwordHash,
      role: Role.OWNER,
      bio: "Founder of ToonsWorld. If it isn't Hindi, it isn't finished.",
      location: "ToonsWorld HQ",
      favoriteAnime: "Naruto Shippuden",
      online: true,
      lastSeenAt: new Date(),
      // Avatar starts empty — the brand mark shows until Faris uploads one.
      avatarUrl: null,
    },
  });

  console.log(`→ owner ready: ${owner.username} (${owner.role}) · id=${owner.id}`);
  console.log("→ seed complete");
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
