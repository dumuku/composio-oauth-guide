/**
 * Made-up research for local work: npm run dev:simulated. The first condition
 * is fixed when Next.js builds for production, so visitors never get this.
 */
export const isSimulation =
  process.env.NODE_ENV !== "production" &&
  process.env.RESEARCH_SIMULATION === "1";
