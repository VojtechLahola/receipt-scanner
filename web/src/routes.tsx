import type { RouteObject } from "react-router";
import { Layout } from "./components/Layout";
import { AuthPage } from "./pages/AuthPage";
import { LogoutPage } from "./pages/LogoutPage";
import { CrashPage, NotFoundPage } from "./pages/NotFoundPage";
import { OverviewPage } from "./pages/OverviewPage";
import { ReceiptsPage } from "./pages/ReceiptsPage";
import { ReviewPage } from "./pages/ReviewPage";
import { UploadPage } from "./pages/UploadPage";

export const routes: RouteObject[] = [
  {
    errorElement: <CrashPage />,
    children: [
      { path: "/login", element: <AuthPage key="login" mode="login" /> },
      { path: "/register", element: <AuthPage key="register" mode="register" /> },
      { path: "/logout", element: <LogoutPage /> },
      {
        element: <Layout />,
        children: [
          { index: true, element: <OverviewPage /> },
          { path: "/upload", element: <UploadPage /> },
          { path: "/receipts", element: <ReceiptsPage /> },
          { path: "/receipts/:id", element: <ReviewPage /> },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
