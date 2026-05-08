import type { UserLanguage } from './types/settings';

type TranslationKey =
  | 'login.welcomeBack'
  | 'login.createAccount'
  | 'login.loginContinue'
  | 'login.fillDetails'
  | 'login.login'
  | 'login.register'
  | 'login.username'
  | 'login.yourName'
  | 'login.email'
  | 'login.password'
  | 'login.yourPassword'
  | 'login.minPassword'
  | 'login.confirmPassword'
  | 'login.repeatPassword'
  | 'login.showPassword'
  | 'login.hidePassword'
  | 'login.invalidEmail'
  | 'login.nameMin'
  | 'login.passwordMin'
  | 'login.passwordMismatch'
  | 'login.unknownError'
  | 'login.signingIn'
  | 'login.creatingAccount'
  | 'strength.weak'
  | 'strength.medium'
  | 'strength.strong'
  | 'sidebar.newChat'
  | 'sidebar.newProject'
  | 'sidebar.projectName'
  | 'sidebar.projectNameRequired'
  | 'sidebar.create'
  | 'sidebar.cancel'
  | 'sidebar.projects'
  | 'sidebar.looseChats'
  | 'sidebar.showProjectChats'
  | 'sidebar.hideProjectChats'
  | 'sidebar.projectMeta'
  | 'sidebar.deleteChat'
  | 'sidebar.deleteProject'
  | 'sidebar.noProjectChats'
  | 'sidebar.logout'
  | 'sidebar.settings'
  | 'sidebar.deleteProjectTitle'
  | 'sidebar.deleteProjectBody'
  | 'sidebar.deletingProject'
  | 'settings.title'
  | 'settings.subtitle'
  | 'settings.backToChat'
  | 'settings.general'
  | 'settings.instructions'
  | 'settings.account'
  | 'settings.connectors'
  | 'settings.loading'
  | 'settings.loadingConnector'
  | 'settings.profile'
  | 'settings.activeAccountInfo'
  | 'settings.user'
  | 'settings.email'
  | 'settings.appearance'
  | 'settings.appearanceDesc'
  | 'settings.theme'
  | 'settings.language'
  | 'settings.themeSystem'
  | 'settings.themeLight'
  | 'settings.themeDark'
  | 'settings.languagePtBr'
  | 'settings.languageEnUs'
  | 'settings.savePreferences'
  | 'settings.saving'
  | 'settings.preferencesSaved'
  | 'settings.instructionsTitle'
  | 'settings.instructionsDesc'
  | 'settings.instructionsLabel'
  | 'settings.instructionsPlaceholder'
  | 'settings.instructionsHint'
  | 'settings.saveInstructions'
  | 'settings.instructionsSaved'
  | 'settings.accountSecurity'
  | 'settings.accountSecurityDesc'
  | 'settings.currentPassword'
  | 'settings.newPassword'
  | 'settings.confirmNewPassword'
  | 'settings.changePassword'
  | 'settings.passwordChanged'
  | 'settings.deletePassword'
  | 'settings.deleteConfirmation'
  | 'settings.deleteConfirmationHint'
  | 'settings.dangerZone'
  | 'settings.dangerZoneDesc'
  | 'settings.deleteAccount'
  | 'settings.deletingAccount'
  | 'settings.connectorsTitle'
  | 'settings.connectorsDesc'
  | 'settings.connected'
  | 'settings.notConnected'
  | 'settings.siteUrl'
  | 'settings.apiKey'
  | 'settings.embedSecretKey'
  | 'settings.saveMetabase'
  | 'settings.metabaseSaved'
  | 'settings.metabaseRemoved'
  | 'settings.remove'
  | 'settings.reload'
  | 'settings.otherConnectors'
  | 'settings.otherConnectorsDesc'
  | 'settings.comingSoon'
  | 'settings.moreConnectorsSoon';

type TranslationMap = Record<TranslationKey, string>;

const ptBR: TranslationMap = {
  'login.welcomeBack': 'Bem-vindo de volta',
  'login.createAccount': 'Criar uma conta',
  'login.loginContinue': 'Faca login para continuar suas conversas',
  'login.fillDetails': 'Preencha os dados para comecar',
  'login.login': 'Entrar',
  'login.register': 'Criar conta',
  'login.username': 'Nome de usuario',
  'login.yourName': 'Seu nome',
  'login.email': 'Email',
  'login.password': 'Senha',
  'login.yourPassword': 'Sua senha',
  'login.minPassword': 'Minimo 6 caracteres',
  'login.confirmPassword': 'Confirmar senha',
  'login.repeatPassword': 'Repita sua senha',
  'login.showPassword': 'Mostrar senha',
  'login.hidePassword': 'Ocultar senha',
  'login.invalidEmail': 'Por favor, insira um email valido.',
  'login.nameMin': 'Nome deve ter pelo menos 2 caracteres.',
  'login.passwordMin': 'A senha deve ter pelo menos 6 caracteres.',
  'login.passwordMismatch': 'As senhas nao coincidem.',
  'login.unknownError': 'Ocorreu um erro. Tente novamente.',
  'login.signingIn': 'Entrando...',
  'login.creatingAccount': 'Criando conta...',
  'strength.weak': 'Fraca',
  'strength.medium': 'Media',
  'strength.strong': 'Forte',
  'sidebar.newChat': 'Novo chat',
  'sidebar.newProject': 'Novo projeto',
  'sidebar.projectName': 'Nome do projeto',
  'sidebar.projectNameRequired': 'Nome obrigatorio.',
  'sidebar.create': 'Criar',
  'sidebar.cancel': 'Cancelar',
  'sidebar.projects': 'Projetos',
  'sidebar.looseChats': 'Chats avulsos',
  'sidebar.showProjectChats': 'Mostrar chats do projeto',
  'sidebar.hideProjectChats': 'Esconder chats do projeto',
  'sidebar.projectMeta': '{chats} chats - {sources} fontes',
  'sidebar.deleteChat': 'Excluir chat',
  'sidebar.deleteProject': 'Excluir projeto',
  'sidebar.noProjectChats': 'Sem chats neste projeto.',
  'sidebar.logout': 'Logout',
  'sidebar.settings': 'Configuracoes',
  'sidebar.deleteProjectTitle': 'Excluir projeto?',
  'sidebar.deleteProjectBody':
    'Projeto {name} sera removido com todas as fontes e chats vinculados. Tem certeza que deseja excluir? Essa acao nao pode ser desfeita.',
  'sidebar.deletingProject': 'Excluindo...',
  'settings.title': 'Configuracoes',
  'settings.subtitle': 'Gerencie preferencias, conta e conectores.',
  'settings.backToChat': 'Voltar para chat',
  'settings.general': 'Geral',
  'settings.instructions': 'Instrucoes',
  'settings.account': 'Conta',
  'settings.connectors': 'Conectores',
  'settings.loading': 'Carregando',
  'settings.loadingConnector': 'Buscando configuracao do conector.',
  'settings.profile': 'Perfil',
  'settings.activeAccountInfo': 'Informacoes da conta ativa.',
  'settings.user': 'Usuario',
  'settings.email': 'Email',
  'settings.appearance': 'Aparencia e idioma',
  'settings.appearanceDesc': 'Ajuste tema e idioma da interface.',
  'settings.theme': 'Tema',
  'settings.language': 'Idioma da interface',
  'settings.themeSystem': 'Sistema',
  'settings.themeLight': 'Claro',
  'settings.themeDark': 'Escuro',
  'settings.languagePtBr': 'Portugues (Brasil)',
  'settings.languageEnUs': 'English (US)',
  'settings.savePreferences': 'Salvar preferencias',
  'settings.saving': 'Salvando...',
  'settings.preferencesSaved': 'Preferencias salvas.',
  'settings.instructionsTitle': 'Instrucoes pessoais',
  'settings.instructionsDesc': 'Defina como assistente deve responder nas proximas conversas.',
  'settings.instructionsLabel': 'Instrucoes',
  'settings.instructionsPlaceholder':
    'Ex.: Responda em portugues, com objetividade, e destaque riscos antes de sugerir mudancas.',
  'settings.instructionsHint': 'Vale para respostas futuras. Historico antigo nao e reescrito.',
  'settings.saveInstructions': 'Salvar instrucoes',
  'settings.instructionsSaved': 'Instrucoes salvas.',
  'settings.accountSecurity': 'Seguranca da conta',
  'settings.accountSecurityDesc': 'Troque sua senha sem sair da aplicacao.',
  'settings.currentPassword': 'Senha atual',
  'settings.newPassword': 'Nova senha',
  'settings.confirmNewPassword': 'Confirmar nova senha',
  'settings.changePassword': 'Alterar senha',
  'settings.passwordChanged': 'Senha alterada.',
  'settings.deletePassword': 'Senha para confirmar',
  'settings.deleteConfirmation': 'Digite DELETE para confirmar',
  'settings.deleteConfirmationHint':
    'Conta, chats, projetos, fontes e conectores serao apagados permanentemente.',
  'settings.dangerZone': 'Zona de perigo',
  'settings.dangerZoneDesc': 'Exclusao de conta e irreversivel.',
  'settings.deleteAccount': 'Excluir conta',
  'settings.deletingAccount': 'Excluindo conta...',
  'settings.connectorsTitle': 'Metabase',
  'settings.connectorsDesc':
    'Configure o site, a API key e a chave secreta de embed para acessar dashboards.',
  'settings.connected': 'Conectado',
  'settings.notConnected': 'Nao conectado',
  'settings.siteUrl': 'Site URL',
  'settings.apiKey': 'API Key',
  'settings.embedSecretKey': 'Embed Secret Key',
  'settings.saveMetabase': 'Salvar Metabase',
  'settings.metabaseSaved': 'Conector Metabase salvo.',
  'settings.metabaseRemoved': 'Conector Metabase removido.',
  'settings.remove': 'Remover',
  'settings.reload': 'Recarregar',
  'settings.otherConnectors': 'Outros conectores',
  'settings.otherConnectorsDesc':
    'Estrutura pronta para Salesforce, Postgres, BigQuery e outros.',
  'settings.comingSoon': 'Em breve',
  'settings.moreConnectorsSoon': 'Novos conectores aparecerao aqui.',
};

const enUS: TranslationMap = {
  'login.welcomeBack': 'Welcome back',
  'login.createAccount': 'Create an account',
  'login.loginContinue': 'Sign in to continue your conversations',
  'login.fillDetails': 'Fill in your details to get started',
  'login.login': 'Sign in',
  'login.register': 'Create account',
  'login.username': 'Username',
  'login.yourName': 'Your name',
  'login.email': 'Email',
  'login.password': 'Password',
  'login.yourPassword': 'Your password',
  'login.minPassword': 'Minimum 6 characters',
  'login.confirmPassword': 'Confirm password',
  'login.repeatPassword': 'Repeat your password',
  'login.showPassword': 'Show password',
  'login.hidePassword': 'Hide password',
  'login.invalidEmail': 'Please enter a valid email.',
  'login.nameMin': 'Name must be at least 2 characters.',
  'login.passwordMin': 'Password must be at least 6 characters.',
  'login.passwordMismatch': 'Passwords do not match.',
  'login.unknownError': 'Something went wrong. Please try again.',
  'login.signingIn': 'Signing in...',
  'login.creatingAccount': 'Creating account...',
  'strength.weak': 'Weak',
  'strength.medium': 'Medium',
  'strength.strong': 'Strong',
  'sidebar.newChat': 'New chat',
  'sidebar.newProject': 'New project',
  'sidebar.projectName': 'Project name',
  'sidebar.projectNameRequired': 'Project name is required.',
  'sidebar.create': 'Create',
  'sidebar.cancel': 'Cancel',
  'sidebar.projects': 'Projects',
  'sidebar.looseChats': 'Standalone chats',
  'sidebar.showProjectChats': 'Show project chats',
  'sidebar.hideProjectChats': 'Hide project chats',
  'sidebar.projectMeta': '{chats} chats - {sources} sources',
  'sidebar.deleteChat': 'Delete chat',
  'sidebar.deleteProject': 'Delete project',
  'sidebar.noProjectChats': 'No chats in this project.',
  'sidebar.logout': 'Logout',
  'sidebar.settings': 'Settings',
  'sidebar.deleteProjectTitle': 'Delete project?',
  'sidebar.deleteProjectBody':
    'Project {name} will be removed together with all linked sources and chats. Are you sure? This action cannot be undone.',
  'sidebar.deletingProject': 'Deleting...',
  'settings.title': 'Settings',
  'settings.subtitle': 'Manage preferences, account, and connectors.',
  'settings.backToChat': 'Back to chat',
  'settings.general': 'General',
  'settings.instructions': 'Instructions',
  'settings.account': 'Account',
  'settings.connectors': 'Connectors',
  'settings.loading': 'Loading',
  'settings.loadingConnector': 'Loading connector settings.',
  'settings.profile': 'Profile',
  'settings.activeAccountInfo': 'Information for active account.',
  'settings.user': 'User',
  'settings.email': 'Email',
  'settings.appearance': 'Appearance and language',
  'settings.appearanceDesc': 'Adjust theme and interface language.',
  'settings.theme': 'Theme',
  'settings.language': 'Interface language',
  'settings.themeSystem': 'System',
  'settings.themeLight': 'Light',
  'settings.themeDark': 'Dark',
  'settings.languagePtBr': 'Portuguese (Brazil)',
  'settings.languageEnUs': 'English (US)',
  'settings.savePreferences': 'Save preferences',
  'settings.saving': 'Saving...',
  'settings.preferencesSaved': 'Preferences saved.',
  'settings.instructionsTitle': 'Personal instructions',
  'settings.instructionsDesc': 'Define how assistant should answer in future conversations.',
  'settings.instructionsLabel': 'Instructions',
  'settings.instructionsPlaceholder':
    'Example: Answer in English, keep replies concise, and call out risks before suggesting changes.',
  'settings.instructionsHint': 'Applies to future responses only. Past history is not rewritten.',
  'settings.saveInstructions': 'Save instructions',
  'settings.instructionsSaved': 'Instructions saved.',
  'settings.accountSecurity': 'Account security',
  'settings.accountSecurityDesc': 'Change your password without leaving the app.',
  'settings.currentPassword': 'Current password',
  'settings.newPassword': 'New password',
  'settings.confirmNewPassword': 'Confirm new password',
  'settings.changePassword': 'Change password',
  'settings.passwordChanged': 'Password changed.',
  'settings.deletePassword': 'Password to confirm',
  'settings.deleteConfirmation': 'Type DELETE to confirm',
  'settings.deleteConfirmationHint':
    'Account, chats, projects, sources, and connectors will be deleted permanently.',
  'settings.dangerZone': 'Danger zone',
  'settings.dangerZoneDesc': 'Account deletion is irreversible.',
  'settings.deleteAccount': 'Delete account',
  'settings.deletingAccount': 'Deleting account...',
  'settings.connectorsTitle': 'Metabase',
  'settings.connectorsDesc':
    'Configure site URL, API key, and embed secret key to access dashboards.',
  'settings.connected': 'Connected',
  'settings.notConnected': 'Not connected',
  'settings.siteUrl': 'Site URL',
  'settings.apiKey': 'API Key',
  'settings.embedSecretKey': 'Embed Secret Key',
  'settings.saveMetabase': 'Save Metabase',
  'settings.metabaseSaved': 'Metabase connector saved.',
  'settings.metabaseRemoved': 'Metabase connector removed.',
  'settings.remove': 'Remove',
  'settings.reload': 'Reload',
  'settings.otherConnectors': 'Other connectors',
  'settings.otherConnectorsDesc':
    'Scaffold ready for Salesforce, Postgres, BigQuery, and others.',
  'settings.comingSoon': 'Coming soon',
  'settings.moreConnectorsSoon': 'New connectors will appear here.',
};

const dictionaries: Record<UserLanguage, TranslationMap> = {
  'pt-BR': ptBR,
  'en-US': enUS,
};

export function t(
  language: UserLanguage,
  key: TranslationKey,
  vars?: Record<string, string | number>
) {
  const template = dictionaries[language]?.[key] ?? ptBR[key];

  if (!vars) return template;

  return Object.entries(vars).reduce(
    (result, [name, value]) => result.replaceAll(`{${name}}`, String(value)),
    template
  );
}
