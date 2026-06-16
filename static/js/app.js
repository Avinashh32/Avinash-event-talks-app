document.addEventListener('DOMContentLoaded', () => {
    // State
    let allEntries = [];
    let selectedCategory = 'all';
    let searchQuery = '';
    let currentTweetEntry = null;

    // DOM Elements
    const loadingState = document.getElementById('loading-state');
    const errorState = document.getElementById('error-state');
    const errorMessage = document.getElementById('error-message');
    const retryBtn = document.getElementById('retry-btn');
    const emptyState = document.getElementById('empty-state');
    const timelineContainer = document.getElementById('timeline-container');
    const filterChipsContainer = document.getElementById('filter-chips-container');
    
    const searchInput = document.getElementById('search-input');
    const searchClearBtn = document.getElementById('search-clear-btn');
    const refreshBtn = document.getElementById('refresh-btn');
    const refreshSvg = document.getElementById('refresh-svg');
    
    // Stats elements
    const statTotal = document.getElementById('stat-total');
    const statLatest = document.getElementById('stat-latest');
    const statCache = document.getElementById('stat-cache');

    // Tweet Modal Elements
    const tweetModal = document.getElementById('tweet-modal');
    const closeModalBtn = document.getElementById('close-modal-btn');
    const cancelTweetBtn = document.getElementById('cancel-tweet-btn');
    const submitTweetBtn = document.getElementById('submit-tweet-btn');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const charCounter = document.getElementById('char-counter');
    const modalSourceTag = document.getElementById('modal-source-tag');
    const modalSourceDate = document.getElementById('modal-source-date');
    const modalSourceText = document.getElementById('modal-source-text');
    const hashtagAddBtns = document.querySelectorAll('.hashtag-add-btn');

    // Init
    fetchReleaseNotes();

    // Event Listeners
    retryBtn.addEventListener('click', () => fetchReleaseNotes());
    
    refreshBtn.addEventListener('click', () => {
        if (refreshBtn.disabled) return;
        fetchReleaseNotes(true);
    });

    // Search functionality
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase().trim();
        
        // Show/hide clear button
        if (searchQuery) {
            searchClearBtn.style.display = 'flex';
        } else {
            searchClearBtn.style.display = 'none';
        }
        
        applyFiltersAndRender();
    });

    searchClearBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        searchClearBtn.style.display = 'none';
        searchInput.focus();
        applyFiltersAndRender();
    });

    // Modal Events
    closeModalBtn.addEventListener('click', closeComposerModal);
    cancelTweetBtn.addEventListener('click', closeComposerModal);
    
    tweetTextarea.addEventListener('input', updateCharCount);

    submitTweetBtn.addEventListener('click', () => {
        const text = tweetTextarea.value.trim();
        if (text.length === 0) return;

        const calculatedCount = calculateTwitterLength(text);
        if (calculatedCount > 280) {
            showToast('Tweet exceeds 280 characters limit!', 'error');
            return;
        }

        // Open Twitter/X Web Intent
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(twitterUrl, '_blank', 'noopener,noreferrer');
        closeComposerModal();
        showToast('Opened Twitter share window!');
    });

    // Add hashtags click
    hashtagAddBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const tag = btn.dataset.tag;
            let currentText = tweetTextarea.value;
            
            // Check if tag is already in text
            if (currentText.includes(tag)) {
                showToast(`Hashtag ${tag} already added!`, 'info');
                return;
            }

            // Append hashtag with correct spacing
            if (currentText.length > 0 && !currentText.endsWith(' ')) {
                tweetTextarea.value += ' ' + tag;
            } else {
                tweetTextarea.value += tag;
            }
            
            tweetTextarea.focus();
            updateCharCount();
        });
    });

    // Functions
    async function fetchReleaseNotes(forceRefresh = false) {
        setLoading(true);
        setError(false);
        
        if (forceRefresh) {
            refreshBtn.disabled = true;
            refreshSvg.classList.add('spinning');
        }

        try {
            const url = forceRefresh ? '/api/release-notes?refresh=true' : '/api/release-notes';
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const result = await response.json();
            
            if (result.status === 'error') {
                throw new Error(result.message);
            }
            
            allEntries = result.data.entries || [];
            
            // Populate metadata
            updateStats(result);
            
            // Generate category filter chips dynamically
            renderCategoryChips();
            
            // Render the timeline
            applyFiltersAndRender();
            
            if (forceRefresh) {
                showToast(result.source === 'live' ? 'Feed refreshed successfully!' : 'Cache refreshed (no new changes).');
            }
        } catch (error) {
            console.error('Error fetching release notes:', error);
            setError(true, error.message);
            showToast('Failed to fetch release notes', 'error');
        } finally {
            setLoading(false);
            if (forceRefresh) {
                refreshBtn.disabled = false;
                refreshSvg.classList.remove('spinning');
            }
        }
    }

    function setLoading(isLoading) {
        if (isLoading) {
            loadingState.classList.remove('hidden');
            timelineContainer.classList.add('hidden');
            emptyState.classList.add('hidden');
        } else {
            loadingState.classList.add('hidden');
        }
    }

    function setError(isError, message = '') {
        if (isError) {
            errorState.classList.remove('hidden');
            timelineContainer.classList.add('hidden');
            emptyState.classList.add('hidden');
            errorMessage.textContent = message;
        } else {
            errorState.classList.add('hidden');
        }
    }

    function updateStats(result) {
        const data = result.data;
        statTotal.textContent = allEntries.length;
        
        if (allEntries.length > 0) {
            // Assume first entry is latest
            statLatest.textContent = allEntries[0].date;
        } else {
            statLatest.textContent = 'N/A';
        }
        
        statCache.textContent = result.source.toUpperCase();
        statCache.className = 'stat-val status-badge ' + (result.source === 'live' ? 'live' : 'cache');
    }

    function renderCategoryChips() {
        // Find unique types
        const types = new Set();
        allEntries.forEach(entry => {
            if (entry.type) {
                types.add(entry.type);
            }
        });
        
        // Convert to sorted array
        const sortedTypes = Array.from(types).sort();
        
        // Preserve standard active state or reset to 'all' if selected is gone
        if (selectedCategory !== 'all' && !types.has(selectedCategory)) {
            selectedCategory = 'all';
        }
        
        // Build html
        let html = `<button class="chip ${selectedCategory === 'all' ? 'active' : ''}" data-category="all">All</button>`;
        
        sortedTypes.forEach(type => {
            html += `<button class="chip ${selectedCategory === type ? 'active' : ''}" data-category="${type}">${type}</button>`;
        });
        
        filterChipsContainer.innerHTML = html;
        
        // Attach click handlers
        filterChipsContainer.querySelectorAll('.chip').forEach(chip => {
            chip.addEventListener('click', (e) => {
                filterChipsContainer.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                selectedCategory = chip.dataset.category;
                applyFiltersAndRender();
            });
        });
    }

    function applyFiltersAndRender() {
        let filtered = allEntries;
        
        // 1. Filter by category chip
        if (selectedCategory !== 'all') {
            filtered = filtered.filter(entry => entry.type === selectedCategory);
        }
        
        // 2. Filter by search query
        if (searchQuery) {
            filtered = filtered.filter(entry => {
                const typeMatch = entry.type ? entry.type.toLowerCase().includes(searchQuery) : false;
                const textMatch = entry.content_text ? entry.content_text.toLowerCase().includes(searchQuery) : false;
                const dateMatch = entry.date ? entry.date.toLowerCase().includes(searchQuery) : false;
                return typeMatch || textMatch || dateMatch;
            });
        }
        
        // Render
        renderTimeline(filtered);
    }

    function renderTimeline(entries) {
        if (entries.length === 0) {
            emptyState.classList.remove('hidden');
            timelineContainer.classList.add('hidden');
            return;
        }
        
        emptyState.classList.add('hidden');
        timelineContainer.classList.remove('hidden');
        
        // Group entries by date
        const groups = {};
        entries.forEach(entry => {
            if (!groups[entry.date]) {
                groups[entry.date] = [];
            }
            groups[entry.date].push(entry);
        });
        
        // Clear container
        timelineContainer.innerHTML = '';
        
        // Generate and append groups
        Object.keys(groups).forEach(date => {
            const dateEntries = groups[date];
            
            const groupEl = document.createElement('div');
            groupEl.className = 'date-group';
            
            // Create Date Node dot
            const nodeEl = document.createElement('div');
            nodeEl.className = 'date-node';
            nodeEl.innerHTML = '<div class="node-dot"></div>';
            groupEl.appendChild(nodeEl);
            
            // Create Date Header
            const headerEl = document.createElement('div');
            headerEl.className = 'date-header';
            headerEl.innerHTML = `
                <span>${date}</span>
                <span class="date-count-badge">${dateEntries.length} ${dateEntries.length === 1 ? 'update' : 'updates'}</span>
            `;
            groupEl.appendChild(headerEl);
            
            // Create Cards for this date
            dateEntries.forEach(entry => {
                const cardEl = document.createElement('div');
                cardEl.className = 'update-card';
                
                // Get type class for coloring badge
                const typeClass = entry.type ? entry.type.toLowerCase().replace(/\s+/g, '-') : 'general';
                
                cardEl.innerHTML = `
                    <div class="card-header">
                        <div class="card-meta">
                            <span class="badge ${typeClass}">${entry.type || 'Update'}</span>
                        </div>
                        <div class="card-actions">
                            <button class="card-action-btn copy-btn" title="Copy link to clipboard">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
                                    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
                                </svg>
                            </button>
                            <button class="card-action-btn tweet-btn-icon" title="Tweet this update">
                                <svg viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                                </svg>
                            </button>
                        </div>
                    </div>
                    <div class="card-content">
                        ${entry.content_html || entry.content_text}
                    </div>
                    <div class="card-footer">
                        <button class="btn btn-tweet card-tweet-btn">
                            <svg class="twitter-icon" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                            </svg>
                            <span>Tweet Update</span>
                        </button>
                    </div>
                `;
                
                // Add event listeners to card actions
                cardEl.querySelector('.copy-btn').addEventListener('click', (e) => {
                    e.stopPropagation();
                    copyToClipboard(entry.link);
                });
                
                const openComposer = (e) => {
                    e.stopPropagation();
                    openComposerModal(entry);
                };
                
                cardEl.querySelector('.tweet-btn-icon').addEventListener('click', openComposer);
                cardEl.querySelector('.card-tweet-btn').addEventListener('click', openComposer);
                
                groupEl.appendChild(cardEl);
            });
            
            timelineContainer.appendChild(groupEl);
        });
    }

    // Modal Handling
    function openComposerModal(entry) {
        currentTweetEntry = entry;
        
        // Setup details
        modalSourceTag.textContent = entry.type || 'Update';
        modalSourceTag.className = 'preview-tag ' + (entry.type ? entry.type.toLowerCase().replace(/\s+/g, '-') : 'general');
        modalSourceDate.textContent = entry.date;
        modalSourceText.textContent = entry.content_text;
        
        // Generate initial draft tweet
        tweetTextarea.value = composeDefaultTweet(entry);
        
        // Show modal
        tweetModal.classList.remove('hidden');
        document.body.style.overflow = 'hidden'; // Disable background scrolling
        
        // Focus textarea and position cursor at end
        tweetTextarea.focus();
        tweetTextarea.setSelectionRange(tweetTextarea.value.length, tweetTextarea.value.length);
        
        updateCharCount();
    }

    function closeComposerModal() {
        tweetModal.classList.add('hidden');
        document.body.style.overflow = ''; // Restore scrolling
        currentTweetEntry = null;
    }

    function composeDefaultTweet(entry) {
        const typePrefix = entry.type ? `[BigQuery ${entry.type}] ` : '[BigQuery Update] ';
        const hashtags = ' #BigQuery #GCP';
        const url = entry.link;
        
        // Twitter counts a URL as 23 characters regardless of length.
        // Let's compute characters available for description:
        // 280 - (prefix length) - (hashtags length + 1 space) - (23 characters for url + 1 space)
        // Space between text and hashtags: 1. Space between hashtags and url: 1.
        const overheadLength = typePrefix.length + hashtags.length + 1 + 23 + 1;
        const availableDescChars = 280 - overheadLength;
        
        let desc = entry.content_text;
        if (desc.length > availableDescChars) {
            desc = desc.substring(0, availableDescChars - 3) + '...';
        }
        
        return `${typePrefix}${desc}${hashtags} ${url}`;
    }

    function calculateTwitterLength(text) {
        // Twitter Link shortening rules:
        // Any link matching URL pattern (http/https) is counted as exactly 23 characters.
        // Let's find URLs in the text.
        const urlRegex = /https?:\/\/[^\s]+/g;
        let plainText = text;
        const matches = text.match(urlRegex) || [];
        
        let urlLengthCredit = 0;
        matches.forEach(match => {
            // Remove the match from the text length count
            plainText = plainText.replace(match, '');
            // Add 23 characters for the shortened URL
            urlLengthCredit += 23;
        });
        
        return plainText.length + urlLengthCredit;
    }

    function updateCharCount() {
        const text = tweetTextarea.value;
        const count = calculateTwitterLength(text);
        
        charCounter.textContent = `${count} / 280`;
        
        // Color coding
        if (count > 280) {
            charCounter.className = 'char-counter error';
            submitTweetBtn.disabled = true;
        } else if (count > 250) {
            charCounter.className = 'char-counter warning';
            submitTweetBtn.disabled = false;
        } else {
            charCounter.className = 'char-counter';
            submitTweetBtn.disabled = false;
        }
    }

    // Helper functions
    function copyToClipboard(text) {
        navigator.clipboard.writeText(text).then(() => {
            showToast('Link copied to clipboard!');
        }).catch(err => {
            console.error('Failed to copy text: ', err);
            showToast('Failed to copy link', 'error');
        });
    }

    function showToast(message, type = 'success') {
        // Remove existing toasts
        const existingToasts = document.querySelectorAll('.toast');
        existingToasts.forEach(t => t.remove());

        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        
        let iconHtml = '';
        if (type === 'success') {
            iconHtml = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>`;
        } else if (type === 'error') {
            iconHtml = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;
        } else {
            iconHtml = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12" y2="8.01"></line></svg>`;
        }

        toast.innerHTML = `${iconHtml}<span>${message}</span>`;
        document.body.appendChild(toast);

        // Remove after 4s
        setTimeout(() => {
            toast.style.animation = 'fadeOut 0.3s forwards';
            setTimeout(() => toast.remove(), 300);
        }, 4000);
    }
});
