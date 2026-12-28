import type { Timestamp } from 'firebase/firestore';

export type TransactionType = 'income' | 'expense';
export type TransactionSource = 'manual' | 'receipt' | 'voice' | 'statement';
export type AccountType = 'cash' | 'bank' | 'ewallet' | 'other';
export type FamilyRoleLabel = 'Suami' | 'Istri' | 'Anak';
export type NotificationType = 'budget_warning' | 'budget_exceeded' | 'daily_reminder';
export type NavTab = 'dashboard' | 'history' | 'reports' | 'settings';

export interface Household {
  id: string;
  name: string;
  ownerUid: string;
  setupComplete: boolean;
  createdAt?: Timestamp | Date;
  updatedAt?: Timestamp | Date;
}

export interface HouseholdMember {
  uid: string;
  householdId: string;
  displayName: string;
  role: 'owner' | 'member';
  inviteCode?: string;
  joinedAt?: Timestamp | Date;
}

export interface HouseholdInvite {
  code: string;
  householdId: string;
  email: string;
  invitedByUid: string;
  used: boolean;
  usedByUid?: string;
  createdAt?: Timestamp | Date;
}

export interface FamilyProfile {
  id: string;
  householdId: string;
  name: string;
  roleLabel: FamilyRoleLabel;
  color: string;
  avatarKey: string;
  pinHash?: string;
  createdAt?: Timestamp | Date;
  updatedAt?: Timestamp | Date;
}

export interface Account {
  id: string;
  householdId: string;
  name: string;
  type: AccountType;
  initialBalance: number;
  icon: string;
  color: string;
  isDefault: boolean;
  createdByUid: string;
  createdAt?: Timestamp | Date;
  updatedAt?: Timestamp | Date;
}

export interface Category {
  id: string;
  householdId: string;
  name: string;
  type: TransactionType;
  monthlyBudget: number;
  icon: string;
  color: string;
  isDefault: boolean;
  createdByUid: string;
  createdAt?: Timestamp | Date;
  updatedAt?: Timestamp | Date;
}

export interface Transaction {
  id: string;
  householdId: string;
  type: TransactionType;
  amount: number;
  categoryId: string;
  categoryName: string;
  profileId: string;
  profileName: string;
  accountId?: string;
  accountName?: string;
  accountType?: AccountType;
  note: string;
  merchant: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  yearKey: string; // YYYY
  source: TransactionSource;
  authorUid: string;
  createdAt?: Timestamp | Date;
  updatedAt?: Timestamp | Date;
}

export interface AppNotification {
  id: string;
  householdId: string;
  type: NotificationType;
  title: string;
  message: string;
  categoryId: string;
  monthKey: string;
  isRead: boolean;
  createdByUid: string;
  createdAt?: Timestamp | Date;
}

export interface HouseholdSettings {
  householdId: string;
  dailyReminderEnabled: boolean;
  dailyReminderTime: string; // HH:MM
  budgetAlertEnabled: boolean;
  currency: 'IDR';
  updatedByUid: string;
  updatedAt?: Timestamp | Date;
}

export interface UserHouseholdLink {
  uid: string;
  householdId: string;
  activeProfileId: string;
  updatedAt?: Timestamp | Date;
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: 'Tunai / Cash',
  bank: 'Bank',
  ewallet: 'E-Wallet',
  other: 'Lainnya',
};

export const DEFAULT_ACCOUNTS: Array<{
  id: string;
  name: string;
  type: AccountType;
  initialBalance: number;
  icon: string;
  color: string;
}> = [
  { id: 'acc_cash', name: 'Cash', type: 'cash', initialBalance: 0, icon: 'banknote', color: '#047857' },
  { id: 'acc_bank', name: 'Bank', type: 'bank', initialBalance: 0, icon: 'landmark', color: '#1D4ED8' },
  { id: 'acc_dana', name: 'DANA', type: 'ewallet', initialBalance: 0, icon: 'smartphone', color: '#0284C7' },
  { id: 'acc_gopay', name: 'GoPay', type: 'ewallet', initialBalance: 0, icon: 'smartphone', color: '#0F766E' },
  { id: 'acc_shopeepay', name: 'ShopeePay', type: 'ewallet', initialBalance: 0, icon: 'credit-card', color: '#EA580C' },
];

export const ACCOUNT_ICON_OPTIONS = ['banknote', 'landmark', 'credit-card', 'smartphone', 'wallet'];

export const DEFAULT_PROFILES: Array<{
  id: string;
  name: string;
  roleLabel: FamilyRoleLabel;
  color: string;
  avatarKey: string;
}> = [
  { id: 'suami', name: 'Suami', roleLabel: 'Suami', color: '#0F766E', avatarKey: 'user-check' },
  { id: 'istri', name: 'Istri', roleLabel: 'Istri', color: '#B45309', avatarKey: 'heart' },
  { id: 'anak', name: 'Anak', roleLabel: 'Anak', color: '#1D4ED8', avatarKey: 'smile' },
];

export const DEFAULT_CATEGORIES: Array<{
  id: string;
  name: string;
  type: TransactionType;
  monthlyBudget: number;
  icon: string;
  color: string;
}> = [
  { id: 'cat_gaji', name: 'Gaji', type: 'income', monthlyBudget: 0, icon: 'wallet', color: '#047857' },
  { id: 'cat_bonus', name: 'Bonus', type: 'income', monthlyBudget: 0, icon: 'gift', color: '#0D9488' },
  { id: 'cat_makan', name: 'Makan', type: 'expense', monthlyBudget: 2500000, icon: 'utensils', color: '#EA580C' },
  { id: 'cat_transport', name: 'Transport', type: 'expense', monthlyBudget: 800000, icon: 'car', color: '#2563EB' },
  { id: 'cat_tagihan', name: 'Tagihan', type: 'expense', monthlyBudget: 1500000, icon: 'receipt', color: '#7C3AED' },
  { id: 'cat_belanja_rumah', name: 'Belanja Rumah', type: 'expense', monthlyBudget: 2000000, icon: 'shopping-cart', color: '#0F766E' },
  { id: 'cat_jajan', name: 'Jajan', type: 'expense', monthlyBudget: 500000, icon: 'coffee', color: '#DB2777' },
  { id: 'cat_cicilan', name: 'Cicilan', type: 'expense', monthlyBudget: 2000000, icon: 'landmark', color: '#B45309' },
  { id: 'cat_lain_lain', name: 'Lain-lain', type: 'expense', monthlyBudget: 500000, icon: 'more-horizontal', color: '#475569' },
];

export const CATEGORY_ICON_OPTIONS = [
  'wallet',
  'gift',
  'utensils',
  'car',
  'receipt',
  'shopping-cart',
  'coffee',
  'landmark',
  'home',
  'heart-pulse',
  'graduation-cap',
  'smartphone',
  'briefcase',
  'plane',
  'shirt',
  'more-horizontal',
];

export const CATEGORY_COLOR_OPTIONS = [
  '#0F766E',
  '#047857',
  '#2563EB',
  '#EA580C',
  '#B45309',
  '#7C3AED',
  '#DB2777',
  '#BE123C',
  '#475569',
];
