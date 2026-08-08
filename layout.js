document.addEventListener('DOMContentLoaded', async () => {
    try {
        // Load Sidebar
        const sidebarRes = await fetch('components/sidebar.html');
        const sidebarHtml = await sidebarRes.text();
        document.getElementById('sidebar-container').innerHTML = sidebarHtml;

        // Load Header
        const headerRes = await fetch('components/header.html');
        const headerHtml = await headerRes.text();
        document.getElementById('header-container').innerHTML = headerHtml;

        // Initialize Tab Navigation (Event Delegation)
        document.body.addEventListener('click', (e) => {
            const btn = e.target.closest('.tab-nav-btn');
            if (!btn) return;

            // Remove active classes from all nav buttons
            document.querySelectorAll('.tab-nav-btn').forEach(b => {
                b.classList.remove('active', 'border-l-4', 'bg-on-secondary-fixed-variant');
                if (b.closest('nav#nav-menu')) {
                    b.classList.add('text-on-secondary-container');
                    b.classList.remove('text-white');
                } else if (b.closest('nav#top-nav-menu')) {
                    b.classList.remove('text-primary', 'font-bold', 'border-b-2', 'pb-1');
                    b.classList.add('text-on-surface-variant');
                }
            });

            // Add active class to clicked
            if (btn.closest('nav#nav-menu')) {
                btn.classList.add('active', 'border-l-4', 'border-primary', 'bg-on-secondary-fixed-variant', 'text-white');
                btn.classList.remove('text-on-secondary-container');
            } else if (btn.closest('nav#top-nav-menu')) {
                btn.classList.add('active', 'text-primary', 'font-bold', 'border-b-2', 'border-primary', 'pb-1');
                btn.classList.remove('text-on-surface-variant');
            }

            // Sync Header & Sidebar active states
            const targetId = btn.getAttribute('data-target');
            document.querySelectorAll(`.tab-nav-btn[data-target="${targetId}"]`).forEach(syncBtn => {
                if (syncBtn !== btn) {
                    if (syncBtn.closest('nav#nav-menu')) {
                        syncBtn.classList.add('active', 'border-l-4', 'border-primary', 'bg-on-secondary-fixed-variant', 'text-white');
                        syncBtn.classList.remove('text-on-secondary-container');
                    } else if (syncBtn.closest('nav#top-nav-menu')) {
                        syncBtn.classList.add('active', 'text-primary', 'font-bold', 'border-b-2', 'border-primary', 'pb-1');
                        syncBtn.classList.remove('text-on-surface-variant');
                    }
                }
            });

            // Switch tab content
            document.querySelectorAll('.tab-content').forEach(c => {
                c.classList.remove('active');
                c.classList.add('hidden');
                c.style.display = '';
            });
            const targetContent = document.getElementById(targetId);
            if (targetContent) {
                targetContent.classList.add('active');
                targetContent.classList.remove('hidden');
                targetContent.style.display = '';
            }
        });
    } catch (err) {
        console.error('Failed to load layout components:', err);
    }
});
