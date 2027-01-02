// Demo mode: open the site with ?demo on the end of the address.
// Supabase is swapped for a pretend database in memory, filled with made-up people.
// Nothing is read from or saved to the real database, and a refresh starts over.
(function () {
    if (!new URLSearchParams(window.location.search).has('demo')) return;

    // Dates are worked out from today, so the demo never goes stale
    const daysFromNow = days => {
        const date = new Date();
        date.setDate(date.getDate() + days);
        return date;
    };
    const long = days => daysFromNow(days).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    const iso = days => daysFromNow(days).toLocaleDateString('en-CA');

    const tenant = (id, name, rent, dueIn, status, method) => ({
        id,
        unit: String(id).padStart(2, '0'),
        name,
        phone: `0700 000 00${id}`,
        secondPhone: '',
        email: `tenant${id}@example.com`,
        monthlyRent: rent,
        rentDueDate: long(dueIn),
        status,
        deposit: rent,
        partPaid: 0,
        payments: method
            ? [{ date: iso(dueIn - 30), month: iso(dueIn - 30).slice(0, 7), amount: rent, method, reference: `DEMO-${id}` }]
            : [],
    });

    const tables = {
        tenants: [
            tenant(1, 'Amani Otieno', 25000, 6, 'Paid', 'M-Pesa'),
            tenant(2, 'Baraka Mwangi', 25000, 9, 'Paid', 'Bank'),
            tenant(3, 'Chiku Njoroge', 25000, 12, 'Paid', 'M-Pesa'),
            tenant(4, 'Daudi Kiprop', 30000, 15, 'Paid', 'Cash'),
            tenant(5, 'Esther Achieng', 30000, 18, 'Paid', 'M-Pesa'),
            tenant(6, 'Farida Hassan', 30000, 21, 'Paid', 'Bank'),
            tenant(7, 'Grace Wambui', 35000, 24, 'Paid', 'M-Pesa'),
            // due 40 days ago, so two months are owed
            { ...tenant(8, 'Hamisi Barasa', 25000, -40, 'Overdue'), partPaid: 10000, payments: [{ date: iso(-38), month: iso(-40).slice(0, 7), amount: 10000, method: 'M-Pesa', reference: 'DEMO-8', part: true }] },
            { ...tenant(9, 'Imani Chebet', 25000, 10, 'Paid', 'Cash'), movedOut: iso(-20), rentDueDate: long(-5) },
        ],
        defects: [
            { id: 1, unit: '02', description: 'Leaking kitchen tap', status: 'Pending', reportedDate: iso(-4), fixedDate: null, tenantName: null },
            { id: 2, unit: '05', description: 'Bedroom window will not close', status: 'IN PROGRESS', reportedDate: iso(-9), fixedDate: null, tenantName: null },
            { id: 3, unit: '01', description: 'Faulty bathroom light', status: 'FIXED', reportedDate: iso(-30), fixedDate: iso(-26), tenantName: 'Amani Otieno' },
        ],
    };
    const owner = { user_metadata: { totalUnits: 10 } };
    let nextId = 100;

    // Answers the same calls that api.js makes to Supabase
    function from(table) {
        let change = rows => rows;
        let single = false;
        const query = {
            select: () => query,
            order: () => query,
            single: () => { single = true; return query; },
            insert: row => { change = () => { tables[table].push({ ...structuredClone(row), id: nextId++ }); return null; }; return query; },
            update: fields => { change = rows => rows.map(row => Object.assign(row, structuredClone(fields))); return query; },
            delete: () => { change = rows => { tables[table] = tables[table].filter(row => !rows.includes(row)); return null; }; return query; },
            eq: (column, value) => {
                const previous = change;
                change = rows => previous(rows.filter(row => String(row[column]) === String(value)));
                return query;
            },
            then: (resolve, reject) => {
                const result = change(tables[table]);
                const data = structuredClone(single ? result?.[0] ?? null : result);
                return Promise.resolve({ data, error: null }).then(resolve, reject);
            },
        };
        return query;
    }

    const auth = {
        getSession: async () => ({ data: { session: {} } }),
        getUser: async () => ({ data: { user: owner }, error: null }),
        updateUser: async ({ data }) => { Object.assign(owner.user_metadata, data); return { error: null }; },
        signOut: async () => ({ error: null }),
    };

    // no SMS is ever sent from the demo
    const functions = {
        invoke: async (name, { body }) => {
            tables.tenants.filter(t => t.id === body.tenantId).forEach(t => { t.lastReminder = iso(0); });
            return { error: null };
        },
    };

    window.supabase = { createClient: () => ({ auth, from, functions }) };
    window.CONFIG = { SUPABASE_URL: '', SUPABASE_KEY: '', TURNSTILE_SITE_KEY: '' };
    // the stylesheet uses this to hide Sign out and show the notice
    document.documentElement.classList.add('demo');
})();