// The MCP address pd dev prints: on Windows, where Node doesn't resolve *.localhost, the /mcp address on localhost.
import { describe, expect, it } from "vitest";
import { mcpAddressLine } from "../src/mcp/http.js";

describe("mcpAddressLine", () => {
  it("names the MCP host's address, with the localhost one beside it", () => {
    expect(mcpAddressLine("mcp.localhost", 4000, "darwin")).toBe("http://mcp.localhost:4000/ (or http://localhost:4000/mcp)");
    expect(mcpAddressLine("mcp.localhost", 4000, "linux")).toBe("http://mcp.localhost:4000/ (or http://localhost:4000/mcp)");
  });
  it("is the localhost address alone on Windows, for any *.localhost host", () => {
    expect(mcpAddressLine("mcp.localhost", 4000, "win32")).toBe("http://localhost:4000/mcp");
    expect(mcpAddressLine("tools.localhost", 4123, "win32")).toBe("http://localhost:4123/mcp");
  });
  it("keeps a host of the project's own on Windows: the hosts file resolves it", () => {
    expect(mcpAddressLine("mcp.test", 4000, "win32")).toBe("http://mcp.test:4000/ (or http://localhost:4000/mcp)");
  });
});
