import { Navigate, Route, Routes } from 'react-router'
import { Layout } from './components/Layout'
import { RequireSession } from './components/RequireSession'
import { SessionProvider } from './lib/session'
import { AddTransactionPage } from './pages/AddTransactionPage'
import { EditTransactionPage } from './pages/EditTransactionPage'
import { ChatPage } from './pages/ChatPage'
import { CategoriesPage } from './pages/CategoriesPage'
import { SettingsPage } from './pages/SettingsPage'
import { TransactionsPage } from './pages/TransactionsPage'
import { HomePage } from './pages/HomePage'
import { InsightsPage } from './pages/InsightsPage'
import { LoginPage } from './pages/LoginPage'

export function App() {
  return (
    <SessionProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireSession />}>
          <Route element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="transactions" element={<TransactionsPage />} />
            <Route path="transactions/new" element={<AddTransactionPage />} />
            <Route path="transactions/:id/edit" element={<EditTransactionPage />} />
            <Route path="insights" element={<InsightsPage />} />
            <Route path="chat" element={<ChatPage />} />
            <Route path="categories" element={<CategoriesPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*"element={<Navigate to="/" replace />} />
          </Route>
        </Route>
      </Routes>
    </SessionProvider>
  )
}
