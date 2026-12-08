import { Outlet, createBrowserRouter } from "react-router-dom";
import { PublicLayout } from "./layouts/public-layout";
import { AdminLayout, RequireAdmin } from "./layouts/admin-layout";
import { AdminGuard } from "./lib/auth";
import { LandingPage } from "./pages/public/landing-page";
import { NotFoundPage, RouteErrorPage } from "./pages/public/not-found-page";
import { LoginPage } from "./pages/admin/login-page";

export const router = createBrowserRouter([
  {
    errorElement: <RouteErrorPage />,
    children: [
      {
        element: <PublicLayout />,
        children: [
          { index: true, element: <LandingPage /> },
          {
            path: "jadwal",
            lazy: async () => ({
              Component: (await import("./pages/public/schedule-page")).SchedulePage,
            }),
          },
          {
            path: "pesan",
            lazy: async () => ({
              Component: (await import("./pages/public/booking-form-page")).BookingFormPage,
            }),
          },
          {
            path: "booking/:code",
            lazy: async () => ({
              Component: (await import("./pages/public/booking-status-page")).BookingStatusPage,
            }),
          },
          {
            path: "booking/:code/reschedule",
            lazy: async () => ({
              Component: (await import("./pages/public/reschedule-page")).ReschedulePage,
            }),
          },
          {
            path: "cek-booking",
            lazy: async () => ({
              Component: (await import("./pages/public/lookup-page")).LookupPage,
            }),
          },
          {
            path: "kebijakan",
            lazy: async () => ({
              Component: (await import("./pages/public/policy-page")).PolicyPage,
            }),
          },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
      { path: "/admin/login", element: <LoginPage /> },
      {
        path: "/admin",
        element: <AdminGuard />,
        children: [
          {
            element: <AdminLayout />,
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import("./pages/admin/dashboard-page")).DashboardPage,
                }),
              },
              {
                path: "jadwal",
                lazy: async () => ({
                  Component: (await import("./pages/admin/schedule-page")).AdminSchedulePage,
                }),
              },
              {
                path: "booking",
                lazy: async () => ({
                  Component: (await import("./pages/admin/bookings-page")).BookingsPage,
                }),
              },
              {
                path: "booking/baru",
                lazy: async () => ({
                  Component: (await import("./pages/admin/manual-booking-page")).ManualBookingPage,
                }),
              },
              {
                path: "booking/:id",
                lazy: async () => ({
                  Component: (await import("./pages/admin/booking-detail-page")).BookingDetailPage,
                }),
              },
              {
                path: "lapangan",
                element: (
                  <RequireAdmin>
                    <Outlet />
                  </RequireAdmin>
                ),
                children: [
                  {
                    index: true,
                    lazy: async () => ({
                      Component: (await import("./pages/admin/courts-page")).CourtsPage,
                    }),
                  },
                ],
              },
              {
                path: "blokir",
                element: (
                  <RequireAdmin>
                    <Outlet />
                  </RequireAdmin>
                ),
                children: [
                  {
                    index: true,
                    lazy: async () => ({
                      Component: (await import("./pages/admin/closures-page")).ClosuresPage,
                    }),
                  },
                ],
              },
              {
                path: "pembayaran",
                element: (
                  <RequireAdmin>
                    <Outlet />
                  </RequireAdmin>
                ),
                children: [
                  {
                    index: true,
                    lazy: async () => ({
                      Component: (await import("./pages/admin/payments-page")).PaymentsPage,
                    }),
                  },
                ],
              },
              {
                path: "pelanggan",
                lazy: async () => ({
                  Component: (await import("./pages/admin/customers-page")).CustomersPage,
                }),
              },
              {
                path: "notifikasi",
                element: (
                  <RequireAdmin>
                    <Outlet />
                  </RequireAdmin>
                ),
                children: [
                  {
                    index: true,
                    lazy: async () => ({
                      Component: (await import("./pages/admin/notifications-page")).NotificationsPage,
                    }),
                  },
                ],
              },
              {
                path: "laporan",
                element: (
                  <RequireAdmin>
                    <Outlet />
                  </RequireAdmin>
                ),
                children: [
                  {
                    index: true,
                    lazy: async () => ({
                      Component: (await import("./pages/admin/reports-page")).ReportsPage,
                    }),
                  },
                ],
              },
              {
                path: "pengaturan",
                element: (
                  <RequireAdmin>
                    <Outlet />
                  </RequireAdmin>
                ),
                children: [
                  {
                    index: true,
                    lazy: async () => ({
                      Component: (await import("./pages/admin/settings-page")).SettingsPage,
                    }),
                  },
                ],
              },
              {
                path: "audit",
                element: (
                  <RequireAdmin>
                    <Outlet />
                  </RequireAdmin>
                ),
                children: [
                  {
                    index: true,
                    lazy: async () => ({
                      Component: (await import("./pages/admin/audit-page")).AuditPage,
                    }),
                  },
                ],
              },
              {
                path: "*",
                lazy: async () => ({
                  Component: (await import("./pages/admin/dashboard-page")).DashboardPage,
                }),
              },
            ],
          },
        ],
      },
    ],
  },
]);
