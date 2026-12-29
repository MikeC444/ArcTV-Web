import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { dateAndTime } from "../../lib/format";
import type { AdminUserDetail } from "../../state/admin";
import { UsersView } from "./UsersView";

const createdAt = "2026-12-27T14:32:07.512Z";
const user = {
  id: "u1", email: "sam@example.com", displayName: "Sam", createdAt, isAdmin: false, plan: null, plusUntil: null, cancelling: false, hasStripeSubscription: false,
  profiles: 1, addons: 0, continueWatching: 0, devices: [], lastSeenAt: createdAt,
};
const detail = { user, profiles: [], devices: [], addons: [], continueWatching: [], myListCount: 0 } as unknown as AdminUserDetail;

vi.mock("../../state/admin", async (original) => ({
  ...(await original<typeof import("../../state/admin")>()),
  fetchAdminUsers: vi.fn(async () => ({ users: [], total: 0 })),
  fetchAdminUser: vi.fn(async () => detail),
}));

describe("when someone joined", () => {
  it("is the date and the time to the second, in the time zone of who is looking", () => {
    expect(dateAndTime(createdAt, "en-GB", "UTC")).toBe("27/12/2026, 14:32:07");
    // past midnight there: the date goes along with the time
    expect(dateAndTime("2026-12-27T23:30:00Z", "en-GB", "Europe/Paris")).toBe("28/12/2026, 00:30:00");
  });

  it("is on a person's page", async () => {
    render(<MemoryRouter><UsersView summary={null} userId="u1" onOpen={() => undefined} onClose={() => undefined} /></MemoryRouter>);
    expect((await screen.findByText("Joined")).nextElementSibling).toHaveTextContent(dateAndTime(createdAt));
  });
});
