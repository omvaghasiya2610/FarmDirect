import 'dotenv/config';
import { connectDB, disconnectDB } from './config/db.js';
import { seedDatabase } from './seed/seedData.js';

const runSeed = async () => {
  try {
    await connectDB();
    const result = await seedDatabase({ clearExisting: true });
    console.log('FarmDirect seed completed successfully:', result.counts);
    console.log('\nSample Accounts (Password shown in README):');
    console.log('  Admin:      admin@farmdirect.in / Admin@123');
    console.log('  Farmer 1:   ramesh@farmdirect.in / Farmer@123 (Approved)');
    console.log('  Farmer 2:   lakshmi@farmdirect.in / Farmer@123 (Approved)');
    console.log('  Farmer 3:   sukhbir@farmdirect.in / Farmer@123 (Pending Approval)');
    console.log('  Customer:   asha@farmdirect.in / Customer@123');
    console.log('  Restaurant: chef@farmdirect.in / Restaurant@123');
    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error('Seed script failed:', err);
    await disconnectDB();
    process.exit(1);
  }
};

runSeed();
