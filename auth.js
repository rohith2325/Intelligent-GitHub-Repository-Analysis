(function () {
    // Check Supabase configuration
    if (!window.supabase || !window.SUPABASE_CONFIG) {
        console.error("Supabase configuration is missing.");
        return;
    }

    // Create a shared Supabase client
    const supabaseClient = window.supabase.createClient(
        window.SUPABASE_CONFIG.url,
        window.SUPABASE_CONFIG.publishableKey
    );

    window.repoMindSupabase = supabaseClient;

    // Create the authentication modal if this page doesn't have one
    if (!document.getElementById("authModal")) {
        document.body.insertAdjacentHTML("beforeend", `
            <div class="auth-modal" id="authModal" hidden>
                <div class="auth-box">
                    <button class="auth-close" id="closeAuth" type="button">&times;</button>

                    <h2 id="authTitle">Welcome Back</h2>
                    <p id="authDescription">Login to your Intelligent GitHub Repository Analysis account.</p>

                    <form id="authForm">
                        <input
                            id="authName"
                            type="text"
                            placeholder="Full Name"
                            autocomplete="name"
                            hidden
                        >

                        <input
                            id="authEmail"
                            type="email"
                            placeholder="Email Address"
                            autocomplete="email"
                            required
                        >

                        <div class="password-field auth-password-field">
                            <input
                                id="authPassword"
                                type="password"
                                placeholder="Password"
                                autocomplete="current-password"
                                required
                            >

                            <button
                                type="button"
                                id="toggleAuthPassword"
                                class="password-eye"
                                aria-label="Show password"
                            >
                                👁
                            </button>
                        </div>
                        <button type="button" id="forgotPassword" class="forgot-password">Forgot Password?</button>
                        <button id="authSubmit" type="submit">Login</button>
                        <p id="authMessage"></p>
                    </form>
                </div>
            </div>
        `);
    }

    const authModal = document.getElementById("authModal");
    const authForm = document.getElementById("authForm");
    const authTitle = document.getElementById("authTitle");
    const authDescription = document.getElementById("authDescription");
    const authName = document.getElementById("authName");
    const authEmail = document.getElementById("authEmail");
    const authPassword = document.getElementById("authPassword");
    const toggleAuthPassword = document.getElementById("toggleAuthPassword");

if (toggleAuthPassword && authPassword) {
    const eyeIcon = `
        <svg viewBox="0 0 24 24" width="21" height="21"
             fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/>
            <circle cx="12" cy="12" r="3"/>
        </svg>`;

    const eyeOffIcon = `
        <svg viewBox="0 0 24 24" width="21" height="21"
             fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 3l18 18"/>
            <path d="M10.6 5.1A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a15.8 15.8 0 0 1-4 4.7"/>
            <path d="M6.2 6.2C3.5 8.1 2 12 2 12s3.6 7 10 7c1.2 0 2.3-.2 3.3-.6"/>
        </svg>`;

    toggleAuthPassword.innerHTML = eyeIcon;

    toggleAuthPassword.addEventListener("click", () => {
        const isHidden = authPassword.type === "password";

        authPassword.type = isHidden ? "text" : "password";
        toggleAuthPassword.innerHTML = isHidden ? eyeOffIcon : eyeIcon;

        toggleAuthPassword.setAttribute(
            "aria-label",
            isHidden ? "Hide password" : "Show password"
        );
    });
}
    const authSubmit = document.getElementById("authSubmit");
    const authMessage = document.getElementById("authMessage");
    const forgotPassword = document.getElementById("forgotPassword");

    if (forgotPassword) {
        forgotPassword.addEventListener("click", async () => {
            const email = authEmail.value.trim();

            if (!email) {
                authMessage.textContent = "Please enter your email address first.";
                authEmail.focus();
                return;
            }

            forgotPassword.disabled = true;
            authMessage.textContent = "Sending password reset email...";

            try {
                const { error } = await supabaseClient.auth.resetPasswordForEmail(
                    email,
                    {
                        redirectTo: `${window.location.origin}/reset-password.html`
                    }
                );

                if (error) throw error;

                authMessage.textContent =
                    "Password reset link sent! Please check your email.";
            } catch (error) {
                authMessage.textContent =
                    error.message || "Unable to send reset email.";
            } finally {
                forgotPassword.disabled = false;
            }
        });
    }
    let authMode = "login";

    // Open login or signup modal
    function openAuthModal(mode = "login") {
        authMode = mode;

        const isSignup = mode === "signup";

        const forgotPassword = document.getElementById("forgotPassword");
        if (forgotPassword) {
            forgotPassword.hidden = isSignup;
        }

        authTitle.textContent = isSignup ? "Create Account" : "Welcome Back";
        authDescription.textContent = isSignup
            ? "Create your Intelligent GitHub Repository Analysis account."
            : "Login to your Intelligent GitHub Repository Analysis account.";

        authName.hidden = !isSignup;
        authName.required = isSignup;

        authPassword.autocomplete = isSignup
            ? "new-password"
            : "current-password";

        authSubmit.textContent = isSignup ? "Sign Up" : "Login";
        authMessage.textContent = "";

        authModal.hidden = false;
    }

    window.openAuthModal = openAuthModal;

    // Close modal
    document.getElementById("closeAuth").addEventListener("click", () => {
        authModal.hidden = true;
    });

    authModal.addEventListener("click", (event) => {
        if (event.target === authModal) {
            authModal.hidden = true;
        }
    });

    // Login and signup buttons
    const loginBtn = document.getElementById("loginBtn");
    const signupBtn = document.getElementById("signupBtn");

    if (loginBtn) {
        loginBtn.addEventListener("click", () => {
            openAuthModal("login");
        });
    }

    if (signupBtn) {
        signupBtn.addEventListener("click", async () => {
            const { data: { session } } =
                await supabaseClient.auth.getSession();

            if (session) {
                const { error } = await supabaseClient.auth.signOut();

                if (error) {
                    alert(error.message);
                }
            } else {
                openAuthModal("signup");
            }
        });
    }

    // Submit login or signup form
    authForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        authSubmit.disabled = true;
        authMessage.textContent = "Please wait...";

        const email = authEmail.value.trim();
        const password = authPassword.value;
        const fullName = authName.value.trim();

        let result;

        try {
            if (authMode === "signup") {
                result = await supabaseClient.auth.signUp({
                    email,
                    password,
                    options: {
                        data: {
                            full_name: fullName
                        }
                    }
                });
            } else {
                result = await supabaseClient.auth.signInWithPassword({
                    email,
                    password
                });
            }

            if (result.error) {
                throw result.error;
            }

            if (authMode === "signup" && !result.data.session) {
                authMessage.textContent =
                    "Account created! Please check your email to confirm your account.";
            } else {
                authMessage.textContent = "Success!";

                setTimeout(() => {
                    authModal.hidden = true;
                    authForm.reset();
                }, 700);
            }
        } catch (error) {
            authMessage.textContent = error.message || "Authentication failed.";
        } finally {
            authSubmit.disabled = false;
        }
    });

    // Update navigation based on login status
    async function updateAuthUI(user) {
        const userProfile = document.getElementById("userProfile");
        const userAvatar = document.getElementById("userAvatar");
        const userDisplayName = document.getElementById("userDisplayName");

        if (user) {
            const name = user.user_metadata?.full_name ||
                user.email.split("@")[0];

            if (userProfile) userProfile.hidden = false;
            if (userDisplayName) userDisplayName.textContent = name;
            if (userAvatar) userAvatar.textContent =
                name.charAt(0).toUpperCase();

            if (loginBtn) loginBtn.hidden = true;
            if (signupBtn) signupBtn.textContent = "Sign Out";
        } else {
            if (userProfile) userProfile.hidden = true;
            if (loginBtn) loginBtn.hidden = false;
            if (signupBtn) signupBtn.textContent = "Sign Up";
        }
    }

    // Restore existing session
    supabaseClient.auth.getSession().then(({ data }) => {
        updateAuthUI(data.session?.user || null);
    });

    // Listen for login and logout changes
    supabaseClient.auth.onAuthStateChange((_event, session) => {
        updateAuthUI(session?.user || null);
    });

})();