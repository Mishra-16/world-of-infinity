from django.urls import path
from .password_views import ChangePasswordView

from .presence_views import PresencePrivacyView
from .views import (
    RegisterView,
    LoginView,
    CurrentUserView,
    LogoutView,
    ScopedTokenRefreshView,
    ProfilePictureView,
)

urlpatterns = [
    path(
        "register/",
        RegisterView.as_view(),
        name="register"
    ),
    path(
        "login/",
        LoginView.as_view(),
        name="login"
    ),
    path(
        "token/refresh/",
        ScopedTokenRefreshView.as_view(),
        name="token_refresh"
    ),
    path(
        "me/",
        CurrentUserView.as_view(),
        name="current_user"
    ),
    path(
        "me/profile-picture/",
        ProfilePictureView.as_view(),
        name="profile_picture"
    ),
    path(
        "logout/",
        LogoutView.as_view(),
        name="logout"
    ),
    path(
    "password/change/",
    ChangePasswordView.as_view(),
    name="change_password"
    ),

    path(
    "privacy/presence/",
    PresencePrivacyView.as_view(),
    name="presence_privacy"
    ),
]