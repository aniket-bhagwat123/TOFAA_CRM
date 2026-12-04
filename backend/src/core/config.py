from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    ENVIRONMENT: str = "development"
    PROJECT_NAME: str = "TOFAA CRM"
    API_V1_STR: str = "/api/v1"
    BACKEND_CORS_ORIGINS: str = "http://localhost:3000"  # comma separated exact origins, e.g. https://crm.tofaa.in
    # Optional pattern for origins that change, like Vercel previews: https://tofaa-crm(-[a-z0-9-]+)?\.vercel\.app
    BACKEND_CORS_ORIGIN_REGEX: str = ""
    FRONTEND_URL: str = "http://localhost:3000"

    # Microsoft Graph mail. When all four are set it is used instead of Resend. Keep the secret out of Git.
    MS_TENANT_ID: str = ""
    MS_CLIENT_ID: str = ""
    MS_CLIENT_SECRET: str = ""
    MS_SENDER_EMAIL: str = ""
    RESEND_API_KEY: str = ""
    RESEND_FROM_EMAIL: str = ""
    # Automatic emails (new gift request, sign-up, new user, overdue follow-up, upcoming occasions). Off by default.
    EMAIL_NOTIFICATIONS_ENABLED: bool = False

    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_JWT_SECRET: str = ""
    SUPABASE_JWT_ALGORITHM: str = "HS256"
    SUPABASE_JWT_AUDIENCE: str = "authenticated"

    # A user holds one active session. It counts as abandoned after this much inactivity.
    # Off by default: KAMs use phone and desktop. Idle logout is enforced by the client.
    SINGLE_SESSION: bool = False
    SESSION_IDLE_MINUTES: int = 30

    # Self sign-up (POST /auth/signup). Admin can never be chosen; every self sign-up needs approval.
    SIGNUP_ENABLED: bool = True
    SIGNUP_REQUIRES_APPROVAL: bool = True  # new accounts stay inactive until an admin activates them in Users
    SIGNUP_ALLOWED_DOMAINS: str = ""  # comma separated, e.g. "tofaa.in,tofaa.com"; empty = any email domain
    SIGNUP_ALLOWED_ROLES: str = "kam,sales_manager,finance"  # roles a person may pick (admin is never allowed)

    # WhatsApp Business Cloud API (Meta). Empty token = click-to-chat fallback only.
    WHATSAPP_TOKEN: str = ""
    WHATSAPP_PHONE_NUMBER_ID: str = ""
    WHATSAPP_VERIFY_TOKEN: str = ""
    WHATSAPP_APP_SECRET: str = ""
    WHATSAPP_COST_PER_CONVERSATION: float = 0.8  # INR estimate for the admin usage view
    # The quotation message with a "View quotation" button. Inside the 24-hour window no template is needed. Outside it
    # Meta needs an approved template: 4 body values (contact name, quotation number, company, total) and one
    # "Visit website" button with the dynamic URL https://<FRONTEND_URL>/s/{{1}}.
    WHATSAPP_QUOTATION_TEMPLATE: str = ""
    WHATSAPP_TEMPLATE_LANGUAGE: str = "en"

    # Phase 2
    COMPANY_NAME: str = "Tofaa India"  # printed on quotations
    # Quotation letterhead footer. Write "\n" in COMPANY_ADDRESS for a line break; empty = the letterhead address.
    COMPANY_ADDRESS: str = ""
    COMPANY_PHONE: str = "+91 9511870124"
    COMPANY_EMAIL: str = "indiatofaa@gmail.com"
    COMPANY_WEBSITE: str = "www.tofaaindia.com"
    COMPANY_GSTIN: str = "27AIEPC1532D2ZY"
    COMPANY_POWERED_BY: str = "SIDDHI GROUP OF COMPANIES"
    ERP_WEBHOOK_SECRET: str = ""  # the ERP signs payment callbacks with this; empty = reject them all
    PAYMENT_FALLBACK_ENABLED: bool = True  # Finance "Confirm payment" button; turn off once the ERP link is live

    # Server-to-server key that TOFAA Gifting OS sends (header X-API-Key) to read the shared Dashboard banners.
    # At least 32 characters; empty or shorter = the integration endpoints refuse every call.
    GIFTING_OS_API_KEY: str = ""
    # People are mastered here and mirrored in Gifting OS. After a People change the CRM tells Gifting OS at this base
    # address (e.g. http://127.0.0.1:8001; https in production). Empty = no notice (Gifting OS then catches up itself).
    # Local development only: use the key and address in .env, not the ones saved in the (shared) database.
    CONNECTION_USE_ENV: bool = False
    GIFTING_OS_API_URL: str = ""
    # Two-way client sync with Gifting OS: every this many seconds, and right after a client change. 0 = off.
    GIFTING_CLIENT_SYNC_SECONDS: int = 0
    # Pilot: emails (comma separated) of the only CRM users who may change gifting data. Empty = every KAM and admin.
    # Everyone allowed to see it still can.
    GIFTING_PILOT_EMAILS: str = ""

    # Order Management System. Empty = no handoff: the KAM moves confirmed requests on by hand.
    OMS_API_URL: str = ""
    OMS_API_KEY: str = ""
    # The key OMS sends (X-API-Key) to call this CRM's order APIs. At least 32 characters; empty = those APIs refuse all.
    OMS_INBOUND_KEY: str = ""
    OMS_WEBHOOK_SECRET: str = ""  # OMS signs its status updates with this; empty = reject them all

    # Client management
    CLIENT_TIER_A: int = 1_000_000  # rupees won in the last 12 months for tier A
    CLIENT_TIER_B: int = 200_000  # and for tier B; below is C
    CLIENT_DORMANT_DAYS: int = 180  # no order and no open project for this long = dormant

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() == "production"

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.BACKEND_CORS_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
