import { render, screen } from "@testing-library/react";

import App from "./App";

describe("App", () => {
  it("redirects signed-out visitors to the login page", async () => {
    window.localStorage.clear();
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "登录 DeepSeek" }),
    ).toBeInTheDocument();
  });
});

