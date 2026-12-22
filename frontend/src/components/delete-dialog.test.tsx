import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeleteDialog } from "@/components/delete-dialog";

const { confirm } = vi.hoisted(() => ({ confirm: vi.fn() }));
vi.mock("@/lib/api", async (original) => ({ ...(await original<object>()), authStaffConfirmPassword: confirm }));

afterEach(() => {
  cleanup();
  confirm.mockReset();
});

function show(onDelete = vi.fn().mockResolvedValue(undefined)) {
  render(
    <DeleteDialog
      trigger={<button type="button">Delete store</button>}
      title="Delete Burger Hub?"
      description="Gone for good."
      success="Deleted."
      onDelete={onDelete}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Delete store" }));
  return onDelete;
}

function type(password: string) {
  fireEvent.change(screen.getByLabelText("Your password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Delete for good" }));
}

describe("DeleteDialog", () => {
  it("deletes only after the password is confirmed, sending the one-time token", async () => {
    confirm.mockResolvedValue({ data: { confirm_token: "tok", expires_in: 120 }, response: new Response() });
    const onDelete = show();
    expect((screen.getByRole("button", { name: "Delete for good" }) as HTMLButtonElement).disabled).toBe(true);
    type("my password");
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith({ "X-Confirm-Token": "tok" }));
    expect(confirm.mock.calls[0][0].body).toEqual({ password: "my password" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the dialog open and deletes nothing when the password is wrong", async () => {
    confirm.mockResolvedValue({
      error: { title: "Bad Request", status: 400, code: "wrong_password", detail: "That password is not right." },
      response: new Response(null, { status: 400 }),
    });
    const onDelete = show();
    type("nope");
    expect((await screen.findByRole("alert")).textContent).toContain("That password is not right.");
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
