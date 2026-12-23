import PortfolioAdmin from "./PortfolioAdmin.jsx";

export const createAdminPage = (initialContent) => function AdminPage() {
  return <PortfolioAdmin initialContent={initialContent} />;
};
