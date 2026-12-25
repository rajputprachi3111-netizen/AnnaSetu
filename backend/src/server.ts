import 'dotenv/config';
import { createApp } from './app.js';
import { createStore } from './db/index.js';

const PORT = Number(process.env.PORT || 4000);
const store = createStore();
const { httpServer } = await createApp(store);

httpServer.listen(PORT, () => {
  console.log(`Food Donation Connect API listening on http://localhost:${PORT}`);
});
