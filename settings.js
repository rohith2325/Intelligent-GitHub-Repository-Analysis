document.addEventListener("DOMContentLoaded", async () => {
    const supabaseClient = window.repoMindSupabase;

    if (!supabaseClient) {
        console.error("Supabase client not found.");
        return;
    }

    const nameInput = document.getElementById("settingsName");
    const emailInput = document.getElementById("settingsEmail");
    const saveButton = document.getElementById("saveProfileBtn");

    // Load the current user's profile
    const { data: { user }, error } = await supabaseClient.auth.getUser();

    if (error || !user) {
        nameInput.placeholder = "Please log in first";
        return;
    }

    nameInput.value = user.user_metadata?.full_name || "";
    emailInput.value = user.email || "";

    // Save profile
    saveButton.addEventListener("click", async () => {
        const fullName = nameInput.value.trim();

        if (!fullName) {
            alert("Please enter your name.");
            return;
        }

        saveButton.disabled = true;
        saveButton.textContent = "Saving...";

        const { error } = await supabaseClient.auth.updateUser({
            data: {
                full_name: fullName
            }
        });

        if (error) {
            alert("Unable to save profile: " + error.message);
        } else {
            alert("Profile updated successfully!");

            const displayName = document.getElementById("userDisplayName");
            const avatar = document.getElementById("userAvatar");

            if (displayName) displayName.textContent = fullName;
            if (avatar) avatar.textContent = fullName.charAt(0).toUpperCase();
        }

        saveButton.disabled = false;
        saveButton.textContent = "Save Profile";
    });
});


// Theme and Appearance Settings
const themeSelector = document.getElementById("settingsTheme");
const accentSelector = document.getElementById("settingsAccentColor");

const systemTheme = window.matchMedia("(prefers-color-scheme: light)");

function applyTheme(theme) {
    const useLightTheme =
        theme === "light" ||
        (theme === "system" && systemTheme.matches);

    document.body.classList.toggle("light-theme", useLightTheme);
}

// Restore saved theme
const savedTheme = localStorage.getItem("repoMindTheme") || "dark";

if (themeSelector) {
    themeSelector.value = savedTheme;
    applyTheme(savedTheme);

    themeSelector.addEventListener("change", () => {
        const selectedTheme = themeSelector.value;

        localStorage.setItem("repoMindTheme", selectedTheme);
        applyTheme(selectedTheme);
    });
}

// Automatically update when device theme changes
systemTheme.addEventListener("change", () => {
    if (localStorage.getItem("repoMindTheme") === "system") {
        applyTheme("system");
    }
});

// Accent colors
const accentColors = {
    red: "#e50914",
    blue: "#2563eb",
    purple: "#9333ea",
    green: "#16a34a",
    orange: "#ea580c",
    pink: "#db2777"
};

const savedAccent = localStorage.getItem("repoMindAccentColor") || "red";

function applyAccent(color) {
    document.documentElement.style.setProperty(
        "--accent-color",
        accentColors[color] || accentColors.red
    );
}

if (accentSelector) {
    accentSelector.value = savedAccent;
    applyAccent(savedAccent);

    accentSelector.addEventListener("change", () => {
        const selectedAccent = accentSelector.value;

        localStorage.setItem("repoMindAccentColor", selectedAccent);
        applyAccent(selectedAccent);
    });
}

// Change Password with Show/Hide
const changePasswordBtn = document.getElementById("changePasswordBtn");
const newPasswordInput = document.getElementById("newPassword");
const toggleNewPassword = document.getElementById("toggleNewPassword");

if (toggleNewPassword && newPasswordInput) {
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

    toggleNewPassword.innerHTML = eyeIcon;

    toggleNewPassword.addEventListener("click", () => {
        const isHidden = newPasswordInput.type === "password";

        newPasswordInput.type = isHidden ? "text" : "password";
        toggleNewPassword.innerHTML = isHidden ? eyeOffIcon : eyeIcon;
        toggleNewPassword.setAttribute(
            "aria-label",
            isHidden ? "Hide password" : "Show password"
        );
    });
}

if (changePasswordBtn && newPasswordInput) {
    changePasswordBtn.addEventListener("click", async () => {
        const newPassword = newPasswordInput.value;

        if (newPassword.length < 6) {
            alert("Password must contain at least 6 characters.");
            return;
        }

        changePasswordBtn.disabled = true;
        changePasswordBtn.textContent = "Updating...";

        const { error } = await window.repoMindSupabase.auth.updateUser({
            password: newPassword
        });

        if (error) {
            alert("Unable to update password: " + error.message);
        } else {
            alert("Password updated successfully!");
            newPasswordInput.value = "";
            newPasswordInput.type = "password";
            toggleNewPassword.textContent = "Show";
        }

        changePasswordBtn.disabled = false;
        changePasswordBtn.textContent = "Update Password";
    });
}

// Settings Sign Out
const settingsSignOut = document.getElementById("settingsSignOut");

if (settingsSignOut) {
    settingsSignOut.addEventListener("click", async () => {
        const confirmed = confirm("Are you sure you want to sign out?");

        if (!confirmed) return;

        settingsSignOut.disabled = true;
        settingsSignOut.textContent = "Signing Out...";

        const { error } = await window.repoMindSupabase.auth.signOut();

        if (error) {
            alert("Unable to sign out: " + error.message);
            settingsSignOut.disabled = false;
            settingsSignOut.textContent = "Sign Out";
            return;
        }

        window.location.href = "dashboard.html";
    });
}