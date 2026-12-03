#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { createServer } from './server.js';
try {
    const server = createServer();
    await server.connect(new StdioServerTransport());
}
catch (error) {
    const message = error instanceof Error ? error.message : 'unknown error';
    console.error(`zeroai-mcp failed to start: ${message}`);
    process.exit(1);
}
