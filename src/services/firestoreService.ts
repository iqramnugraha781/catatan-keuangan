import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentSnapshot,
  type QueryConstraint,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_ACCOUNTS,
  DEFAULT_CATEGORIES,
  DEFAULT_PROFILES,
  type Account,
  type AccountType,
  type AppNotification,
  type Category,
  type FamilyProfile,
  type Household,
  type HouseholdInvite,
  type HouseholdMember,
  type HouseholdSettings,
  type Transaction,
  type TransactionSource,
  type TransactionType,
  type UserHouseholdLink,
} from '../types';
import { createInviteCode, createSafeId, formatRupiah, getCurrentMonthKey } from '../utils/format';

export async function getUserHouseholdLink(uid: string): Promise<UserHouseholdLink | null> {
  const path = `userHouseholds/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'userHouseholds', uid));
    return snap.exists() ? (snap.data() as UserHouseholdLink) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateActiveProfileLink(uid: string, activeProfileId: string): Promise<void> {
  const path = `userHouseholds/${uid}`;
  try {
    await updateDoc(doc(db, 'userHouseholds', uid), {
      activeProfileId: activeProfileId.slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function initializeHousehold(params: {
  uid: string;
  displayName: string;
  householdName: string;
  initialProfileId?: string;
}): Promise<UserHouseholdLink> {
  const { uid, displayName, householdName, initialProfileId = 'suami' } = params;
  const householdId = createSafeId('hh');
  const safeHouseholdName = householdName.trim().slice(0, 80) || 'Keluarga Saya';
  const safeDisplayName = displayName.trim().slice(0, 80) || 'Anggota Keluarga';
  const safeProfileId = ['suami', 'istri', 'anak'].includes(initialProfileId) ? initialProfileId : 'suami';

  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'households', householdId), {
      id: householdId,
      name: safeHouseholdName,
      ownerUid: uid,
      setupComplete: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'households', householdId, 'members', uid), {
      uid,
      householdId,
      displayName: safeDisplayName,
      role: 'owner',
      joinedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'userHouseholds', uid), {
      uid,
      householdId,
      activeProfileId: safeProfileId,
      updatedAt: serverTimestamp(),
    });

    for (const profile of DEFAULT_PROFILES) {
      batch.set(doc(db, 'households', householdId, 'profiles', profile.id), {
        id: profile.id,
        householdId,
        name: profile.name,
        roleLabel: profile.roleLabel,
        color: profile.color,
        avatarKey: profile.avatarKey,
        pinHash: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const cat of DEFAULT_CATEGORIES) {
      batch.set(doc(db, 'households', householdId, 'categories', cat.id), {
        id: cat.id,
        householdId,
        name: cat.name,
        type: cat.type,
        monthlyBudget: cat.monthlyBudget,
        icon: cat.icon,
        color: cat.color,
        isDefault: true,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const acc of DEFAULT_ACCOUNTS) {
      batch.set(doc(db, 'households', householdId, 'accounts', acc.id), {
        id: acc.id,
        householdId,
        name: acc.name,
        type: acc.type,
        initialBalance: acc.initialBalance,
        icon: acc.icon,
        color: acc.color,
        isDefault: true,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'households', householdId, 'settings', 'preferences'), {
      householdId,
      dailyReminderEnabled: true,
      dailyReminderTime: '20:00',
      budgetAlertEnabled: true,
      currency: 'IDR',
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return { uid, householdId, activeProfileId: safeProfileId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `households/${householdId}`);
  }
}

export async function createHouseholdInvite(householdId: string, email: string): Promise<HouseholdInvite> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Belum login.');
  const normalizedEmail = email.trim().toLowerCase().slice(0, 160);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Format alamat email tidak valid.');
  }
  const code = createInviteCode();
  const path = `households/${householdId}/invites/${code}`;
  try {
    const payload = {
      code,
      householdId,
      email: normalizedEmail,
      invitedByUid: uid,
      used: false,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'households', householdId, 'invites', code), payload);
    return {
      code,
      householdId,
      email: normalizedEmail,
      invitedByUid: uid,
      used: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteHouseholdInvite(householdId: string, code: string): Promise<void> {
  const path = `households/${householdId}/invites/${code}`;
  try {
    await deleteDoc(doc(db, 'households', householdId, 'invites', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function joinHouseholdWithInvite(params: {
  householdId: string;
  inviteCode: string;
  displayName: string;
  preferredProfileId?: string;
}): Promise<UserHouseholdLink> {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('Silakan login dengan akun Google terlebih dahulu.');
  const hid = params.householdId.trim();
  const code = params.inviteCode.trim().toUpperCase();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(hid)) {
    throw new Error('ID Keluarga tidak valid.');
  }
  if (!/^[A-Z0-9]{6,12}$/.test(code)) {
    throw new Error('Kode undangan tidak valid.');
  }

  const invitePath = `households/${hid}/invites/${code}`;
  try {
    const inviteSnap = await getDoc(doc(db, 'households', hid, 'invites', code));
    if (!inviteSnap.exists()) {
      throw new Error('Undangan tidak ditemukan atau email Anda belum diundang ke keluarga ini.');
    }
    const inviteData = inviteSnap.data() as HouseholdInvite;
    if (inviteData.used) {
      throw new Error('Kode undangan sudah pernah digunakan.');
    }
    if (inviteData.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new Error(`Kode undangan ini ditujukan untuk ${inviteData.email}, bukan ${user.email}.`);
    }

    const activeProfileId = ['suami', 'istri', 'anak'].includes(params.preferredProfileId || '')
      ? (params.preferredProfileId as string)
      : 'istri';

    const batch = writeBatch(db);
    batch.update(doc(db, 'households', hid, 'invites', code), {
      used: true,
      usedByUid: user.uid,
    });
    batch.set(doc(db, 'households', hid, 'members', user.uid), {
      uid: user.uid,
      householdId: hid,
      displayName: (params.displayName || user.displayName || 'Anggota Keluarga').trim().slice(0, 80),
      role: 'member',
      inviteCode: code,
      joinedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'userHouseholds', user.uid), {
      uid: user.uid,
      householdId: hid,
      activeProfileId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return { uid: user.uid, householdId: hid, activeProfileId };
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Undangan') || error.message.includes('Kode'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, invitePath);
  }
}

export async function getHousehold(householdId: string): Promise<Household | null> {
  const path = `households/${householdId}`;
  try {
    const snap = await getDoc(doc(db, 'households', householdId));
    return snap.exists() ? (snap.data() as Household) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateHouseholdName(householdId: string, name: string): Promise<void> {
  const path = `households/${householdId}`;
  const cleanName = name.trim().slice(0, 80);
  if (!cleanName) throw new Error('Nama keluarga tidak boleh kosong.');
  try {
    await updateDoc(doc(db, 'households', householdId), {
      name: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getHouseholdMembers(householdId: string): Promise<HouseholdMember[]> {
  const path = `households/${householdId}/members`;
  try {
    const q = query(collection(db, 'households', householdId, 'members'), where('householdId', '==', householdId), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as HouseholdMember);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getHouseholdInvites(householdId: string): Promise<HouseholdInvite[]> {
  const path = `households/${householdId}/invites`;
  try {
    const q = query(collection(db, 'households', householdId, 'invites'), where('householdId', '==', householdId), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as HouseholdInvite);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateProfile(
  householdId: string,
  profileId: string,
  updates: { name?: string; color?: string; avatarKey?: string; pinHash?: string },
): Promise<void> {
  const path = `households/${householdId}/profiles/${profileId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) {
    const clean = updates.name.trim().slice(0, 40);
    if (!clean) throw new Error('Nama anggota tidak boleh kosong.');
    payload.name = clean;
  }
  if (updates.color !== undefined) payload.color = updates.color.slice(0, 20);
  if (updates.avatarKey !== undefined) payload.avatarKey = updates.avatarKey.slice(0, 24);
  if (updates.pinHash !== undefined) payload.pinHash = updates.pinHash.slice(0, 128);
  try {
    await updateDoc(doc(db, 'households', householdId, 'profiles', profileId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveCategory(
  householdId: string,
  data: {
    id?: string;
    name: string;
    type: TransactionType;
    monthlyBudget: number;
    icon: string;
    color: string;
  },
): Promise<Category> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Belum login.');
  const name = data.name.trim().slice(0, 50);
  if (!name) throw new Error('Nama kategori tidak boleh kosong.');
  const monthlyBudget = Math.max(0, Math.min(Math.round(Number(data.monthlyBudget) || 0), 100_000_000_000));

  if (data.id) {
    const path = `households/${householdId}/categories/${data.id}`;
    try {
      await updateDoc(doc(db, 'households', householdId, 'categories', data.id), {
        name,
        type: data.type,
        monthlyBudget,
        icon: data.icon.slice(0, 32),
        color: data.color.slice(0, 20),
        updatedAt: serverTimestamp(),
      });
      return {
        id: data.id,
        householdId,
        name,
        type: data.type,
        monthlyBudget,
        icon: data.icon,
        color: data.color,
        isDefault: false,
        createdByUid: uid,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const id = createSafeId('cat');
    const path = `households/${householdId}/categories/${id}`;
    try {
      await setDoc(doc(db, 'households', householdId, 'categories', id), {
        id,
        householdId,
        name,
        type: data.type,
        monthlyBudget,
        icon: data.icon.slice(0, 32),
        color: data.color.slice(0, 20),
        isDefault: false,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        id,
        householdId,
        name,
        type: data.type,
        monthlyBudget,
        icon: data.icon,
        color: data.color,
        isDefault: false,
        createdByUid: uid,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function deleteCategory(householdId: string, categoryId: string): Promise<void> {
  const path = `households/${householdId}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'households', householdId, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAccount(
  householdId: string,
  data: {
    id?: string;
    name: string;
    type: AccountType;
    initialBalance: number;
    icon: string;
    color: string;
  },
): Promise<Account> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Belum login.');
  const name = data.name.trim().slice(0, 50);
  if (!name) throw new Error('Nama dompet/rekening tidak boleh kosong.');
  const initialBalance = Math.max(-100_000_000_000, Math.min(Math.round(Number(data.initialBalance) || 0), 100_000_000_000));
  const type: AccountType = ['cash', 'bank', 'ewallet', 'other'].includes(data.type) ? data.type : 'other';
  const icon = data.icon.slice(0, 32) || 'wallet';
  const color = data.color.slice(0, 20) || '#0F766E';

  if (data.id) {
    const path = `households/${householdId}/accounts/${data.id}`;
    try {
      await updateDoc(doc(db, 'households', householdId, 'accounts', data.id), {
        name,
        type,
        initialBalance,
        icon,
        color,
        updatedAt: serverTimestamp(),
      });
      return {
        id: data.id,
        householdId,
        name,
        type,
        initialBalance,
        icon,
        color,
        isDefault: false,
        createdByUid: uid,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const id = createSafeId('acc');
    const path = `households/${householdId}/accounts/${id}`;
    try {
      await setDoc(doc(db, 'households', householdId, 'accounts', id), {
        id,
        householdId,
        name,
        type,
        initialBalance,
        icon,
        color,
        isDefault: false,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        id,
        householdId,
        name,
        type,
        initialBalance,
        icon,
        color,
        isDefault: false,
        createdByUid: uid,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function deleteAccount(householdId: string, accountId: string): Promise<void> {
  const path = `households/${householdId}/accounts/${accountId}`;
  try {
    await deleteDoc(doc(db, 'households', householdId, 'accounts', accountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedDefaultAccounts(householdId: string): Promise<Account[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Belum login.');
  const path = `households/${householdId}/accounts`;
  try {
    const batch = writeBatch(db);
    const created: Account[] = [];
    for (const acc of DEFAULT_ACCOUNTS) {
      batch.set(doc(db, 'households', householdId, 'accounts', acc.id), {
        id: acc.id,
        householdId,
        name: acc.name,
        type: acc.type,
        initialBalance: acc.initialBalance,
        icon: acc.icon,
        color: acc.color,
        isDefault: true,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({
        id: acc.id,
        householdId,
        name: acc.name,
        type: acc.type,
        initialBalance: acc.initialBalance,
        icon: acc.icon,
        color: acc.color,
        isDefault: true,
        createdByUid: uid,
      });
    }
    await batch.commit();
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface SaveTransactionInput {
  id?: string;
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
  source: TransactionSource;
}

export async function saveTransaction(householdId: string, input: SaveTransactionInput): Promise<Transaction> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Belum login.');
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000_000) {
    throw new Error('Nominal transaksi harus lebih dari Rp0.');
  }
  const date = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(input.date) ? input.date : `${getCurrentMonthKey()}-01`;
  const monthKey = date.slice(0, 7);
  const yearKey = date.slice(0, 4);
  const cleanNote = input.note.trim().slice(0, 240);
  const cleanMerchant = input.merchant.trim().slice(0, 100);
  const cleanCatName = input.categoryName.trim().slice(0, 50) || 'Lain-lain';
  const cleanProfileName = input.profileName.trim().slice(0, 40) || 'Keluarga';

  const accountFields: { accountId?: string; accountName?: string; accountType?: AccountType } = {};
  if (input.accountId && input.accountId.trim()) {
    accountFields.accountId = input.accountId.trim().slice(0, 64);
    accountFields.accountName = (input.accountName || '').trim().slice(0, 50);
    if (input.accountType && ['cash', 'bank', 'ewallet', 'other'].includes(input.accountType)) {
      accountFields.accountType = input.accountType;
    }
  }

  if (input.id) {
    const path = `households/${householdId}/transactions/${input.id}`;
    try {
      await updateDoc(doc(db, 'households', householdId, 'transactions', input.id), {
        type: input.type,
        amount,
        categoryId: input.categoryId,
        categoryName: cleanCatName,
        profileId: input.profileId,
        profileName: cleanProfileName,
        ...accountFields,
        note: cleanNote,
        merchant: cleanMerchant,
        date,
        monthKey,
        yearKey,
        source: input.source,
        updatedAt: serverTimestamp(),
      });
      return {
        id: input.id,
        householdId,
        type: input.type,
        amount,
        categoryId: input.categoryId,
        categoryName: cleanCatName,
        profileId: input.profileId,
        profileName: cleanProfileName,
        ...accountFields,
        note: cleanNote,
        merchant: cleanMerchant,
        date,
        monthKey,
        yearKey,
        source: input.source,
        authorUid: uid,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    const id = createSafeId('tx');
    const path = `households/${householdId}/transactions/${id}`;
    try {
      await setDoc(doc(db, 'households', householdId, 'transactions', id), {
        id,
        householdId,
        type: input.type,
        amount,
        categoryId: input.categoryId,
        categoryName: cleanCatName,
        profileId: input.profileId,
        profileName: cleanProfileName,
        ...accountFields,
        note: cleanNote,
        merchant: cleanMerchant,
        date,
        monthKey,
        yearKey,
        source: input.source,
        authorUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        id,
        householdId,
        type: input.type,
        amount,
        categoryId: input.categoryId,
        categoryName: cleanCatName,
        profileId: input.profileId,
        profileName: cleanProfileName,
        ...accountFields,
        note: cleanNote,
        merchant: cleanMerchant,
        date,
        monthKey,
        yearKey,
        source: input.source,
        authorUid: uid,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function batchImportTransactions(
  householdId: string,
  items: SaveTransactionInput[],
): Promise<Transaction[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Belum login.');
  const validItems = items.filter((item) => {
    const amt = Math.round(Number(item.amount));
    return Number.isFinite(amt) && amt > 0 && amt <= 100_000_000_000;
  });
  if (validItems.length === 0) return [];

  const path = `households/${householdId}/transactions`;
  const created: Transaction[] = [];
  const CHUNK_SIZE = 400;

  try {
    for (let i = 0; i < validItems.length; i += CHUNK_SIZE) {
      const chunk = validItems.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const input of chunk) {
        const id = createSafeId('tx');
        const amount = Math.round(Number(input.amount));
        const date = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(input.date) ? input.date : `${getCurrentMonthKey()}-01`;
        const monthKey = date.slice(0, 7);
        const yearKey = date.slice(0, 4);
        const cleanNote = input.note.trim().slice(0, 240);
        const cleanMerchant = input.merchant.trim().slice(0, 100);
        const cleanCatName = input.categoryName.trim().slice(0, 50) || 'Lain-lain';
        const cleanProfileName = input.profileName.trim().slice(0, 40) || 'Keluarga';

        const accountFields: { accountId?: string; accountName?: string; accountType?: AccountType } = {};
        if (input.accountId && input.accountId.trim()) {
          accountFields.accountId = input.accountId.trim().slice(0, 64);
          accountFields.accountName = (input.accountName || '').trim().slice(0, 50);
          if (input.accountType && ['cash', 'bank', 'ewallet', 'other'].includes(input.accountType)) {
            accountFields.accountType = input.accountType;
          }
        }

        const docData = {
          id,
          householdId,
          type: input.type,
          amount,
          categoryId: input.categoryId,
          categoryName: cleanCatName,
          profileId: input.profileId,
          profileName: cleanProfileName,
          ...accountFields,
          note: cleanNote,
          merchant: cleanMerchant,
          date,
          monthKey,
          yearKey,
          source: 'statement' as TransactionSource,
          authorUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        batch.set(doc(db, 'households', householdId, 'transactions', id), docData);
        created.push({
          id,
          householdId,
          type: input.type,
          amount,
          categoryId: input.categoryId,
          categoryName: cleanCatName,
          profileId: input.profileId,
          profileName: cleanProfileName,
          ...accountFields,
          note: cleanNote,
          merchant: cleanMerchant,
          date,
          monthKey,
          yearKey,
          source: 'statement',
          authorUid: uid,
        });
      }
      await batch.commit();
    }
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTransaction(householdId: string, transactionId: string): Promise<void> {
  const path = `households/${householdId}/transactions/${transactionId}`;
  try {
    await deleteDoc(doc(db, 'households', householdId, 'transactions', transactionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchTransactionsPage(params: {
  householdId: string;
  pageSize?: number;
  lastDoc?: DocumentSnapshot | null;
  monthKey?: string;
}): Promise<{ items: Transaction[]; lastDoc: DocumentSnapshot | null; hasMore: boolean }> {
  const { householdId, pageSize = 25, lastDoc = null, monthKey } = params;
  const path = `households/${householdId}/transactions`;
  const colRef = collection(db, 'households', householdId, 'transactions');

  try {
    const constraints: QueryConstraint[] = [where('householdId', '==', householdId)];
    if (monthKey) {
      constraints.push(where('monthKey', '==', monthKey));
    }
    constraints.push(orderBy('date', 'desc'));
    constraints.push(orderBy(documentId(), 'desc'));
    if (lastDoc) {
      constraints.push(startAfter(lastDoc));
    }
    constraints.push(limit(pageSize));

    const snap = await getDocs(query(colRef, ...constraints));
    const items = snap.docs.map((d) => d.data() as Transaction);
    return {
      items,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (error) {
    // Fallback if composite index is absent on Standard edition
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('failed-precondition') || msg.includes('index')) {
      const fallbackConstraints: QueryConstraint[] = [where('householdId', '==', householdId)];
      if (monthKey) {
        fallbackConstraints.push(where('monthKey', '==', monthKey));
      }
      fallbackConstraints.push(limit(300));
      const snap = await getDocs(query(colRef, ...fallbackConstraints));
      const items = snap.docs
        .map((d) => d.data() as Transaction)
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
      return { items, lastDoc: null, hasMore: false };
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchTransactionsByYear(householdId: string, yearKey: string): Promise<Transaction[]> {
  const path = `households/${householdId}/transactions`;
  try {
    const q = query(
      collection(db, 'households', householdId, 'transactions'),
      where('householdId', '==', householdId),
      where('yearKey', '==', yearKey),
      limit(1000),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Transaction)
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createNotificationIfNeeded(params: {
  householdId: string;
  id: string;
  type: AppNotification['type'];
  title: string;
  message: string;
  categoryId?: string;
  monthKey?: string;
}): Promise<AppNotification | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  const safeId = params.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `households/${params.householdId}/notifications/${safeId}`;
  try {
    const ref = doc(db, 'households', params.householdId, 'notifications', safeId);
    const existing = await getDoc(ref);
    if (existing.exists()) return null;
    await setDoc(ref, {
      id: safeId,
      householdId: params.householdId,
      type: params.type,
      title: params.title.slice(0, 100),
      message: params.message.slice(0, 300),
      categoryId: (params.categoryId || '').slice(0, 64),
      monthKey: (params.monthKey || '').slice(0, 7),
      isRead: false,
      createdByUid: uid,
      createdAt: serverTimestamp(),
    });
    return {
      id: safeId,
      householdId: params.householdId,
      type: params.type,
      title: params.title.slice(0, 100),
      message: params.message.slice(0, 300),
      categoryId: params.categoryId || '',
      monthKey: params.monthKey || '',
      isRead: false,
      createdByUid: uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markNotificationRead(householdId: string, notificationId: string): Promise<void> {
  const path = `households/${householdId}/notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'households', householdId, 'notifications', notificationId), {
      isRead: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteNotification(householdId: string, notificationId: string): Promise<void> {
  const path = `households/${householdId}/notifications/${notificationId}`;
  try {
    await deleteDoc(doc(db, 'households', householdId, 'notifications', notificationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveHouseholdSettings(
  householdId: string,
  updates: {
    dailyReminderEnabled: boolean;
    dailyReminderTime: string;
    budgetAlertEnabled: boolean;
  },
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Belum login.');
  const path = `households/${householdId}/settings/preferences`;
  const time = /^[0-2][0-9]:[0-5][0-9]$/.test(updates.dailyReminderTime) ? updates.dailyReminderTime : '20:00';
  try {
    await updateDoc(doc(db, 'households', householdId, 'settings', 'preferences'), {
      dailyReminderEnabled: updates.dailyReminderEnabled,
      dailyReminderTime: time,
      budgetAlertEnabled: updates.budgetAlertEnabled,
      currency: 'IDR',
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function evaluateBudgetAlert(params: {
  householdId: string;
  category: Category;
  monthKey: string;
  allTransactions: Transaction[];
  budgetAlertEnabled: boolean;
}): Promise<{ title: string; message: string; type: 'budget_warning' | 'budget_exceeded' } | null> {
  const { householdId, category, monthKey, allTransactions, budgetAlertEnabled } = params;
  if (!budgetAlertEnabled || category.type !== 'expense' || category.monthlyBudget <= 0) {
    return null;
  }

  const spent = allTransactions
    .filter((tx) => tx.type === 'expense' && tx.categoryId === category.id && tx.monthKey === monthKey)
    .reduce((sum, tx) => sum + tx.amount, 0);

  const ratio = spent / category.monthlyBudget;
  if (ratio >= 1) {
    const over = spent - category.monthlyBudget;
    const title = `Anggaran ${category.name} Terlampaui`;
    const message = `Pengeluaran kategori ${category.name} bulan ${monthKey} sudah mencapai ${formatRupiah(spent)} (melewati batas ${formatRupiah(category.monthlyBudget)} sebesar ${formatRupiah(over)}).`;
    await createNotificationIfNeeded({
      householdId,
      id: `over_${category.id}_${monthKey}`,
      type: 'budget_exceeded',
      title,
      message,
      categoryId: category.id,
      monthKey,
    });
    return { title, message, type: 'budget_exceeded' };
  }

  if (ratio >= 0.8) {
    const percent = Math.round(ratio * 100);
    const title = `Anggaran ${category.name} Hampir Penuh (${percent}%)`;
    const message = `Pengeluaran kategori ${category.name} sudah mencapai ${formatRupiah(spent)} dari batas ${formatRupiah(category.monthlyBudget)}. Sisa ${formatRupiah(category.monthlyBudget - spent)}.`;
    await createNotificationIfNeeded({
      householdId,
      id: `warn_${category.id}_${monthKey}`,
      type: 'budget_warning',
      title,
      message,
      categoryId: category.id,
      monthKey,
    });
    return { title, message, type: 'budget_warning' };
  }

  return null;
}

export type { Account, FamilyProfile, HouseholdSettings };
