import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Port 5174 so OpsOps can run alongside the CRM client (5173).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5174 },
})
