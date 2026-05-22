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
  | 'sidebar.today'
  | 'sidebar.yesterday'
  | 'sidebar.last7days'
  | 'sidebar.older'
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
  | 'settings.moreConnectorsSoon'
  | 'settings.tavilyTitle'
  | 'settings.tavilyDesc'
  | 'settings.tavilyApiKey'
  | 'settings.tavilyApiKeyPlaceholder'
  | 'settings.saveTavily'
  | 'settings.tavilyConnected'
  | 'settings.tavilyNotConnected'
  | 'login.emailPlaceholder'
  | 'sidebar.createProjectFailed'
  | 'sidebar.removeProjectFailed'
  | 'sidebar.searchPlaceholder'
  | 'sidebar.searchNoResults'
  | 'sidebar.searchError'
  | 'sidebar.searchResultIn'
  | 'chat.activeProject'
  | 'chat.noProject'
  | 'chat.sourcesTab'
  | 'chat.loadingMessages'
  | 'chat.emptyGreeting'
  | 'chat.disclaimer'
  | 'chat.preparingConversation'
  | 'chat.uploadingFiles'
  | 'chat.updatingMessage'
  | 'chat.responseInterrupted'
  | 'chat.errorPrefix'
  | 'chat.errorGeneratingNewResponse'
  | 'chat.analyzeAttachments'
  | 'chat.sourcesConsulted'
  | 'chat.imageSourcesConsulted'
  | 'chat.downloadAttachmentFailed'
  | 'chat.startStreamingFailed'
  | 'chatinput.fileBlocked'
  | 'chatinput.fileTypeNotAllowed'
  | 'chatinput.fileTooLarge'
  | 'chatinput.emptyFile'
  | 'chatinput.fileLimitExceeded'
  | 'chatinput.attachedFiles'
  | 'chatinput.removeFile'
  | 'chatinput.addFiles'
  | 'chatinput.waitingResponse'
  | 'chatinput.typeMessage'
  | 'chatinput.stopResponse'
  | 'chatinput.sendMessage'
  | 'chatinput.web'
  | 'chatinput.webSearchOn'
  | 'chatinput.webSearchOff'
  | 'message.editActions'
  | 'message.cancelEdit'
  | 'message.saveAndResend'
  | 'message.messageActions'
  | 'message.editMessage'
  | 'message.edit'
  | 'message.copied'
  | 'message.copyResponse'
  | 'message.copy'
  | 'message.redoResponse'
  | 'message.redoing'
  | 'message.redo'
  | 'attachment.attachedFiles'
  | 'attachment.ready'
  | 'attachment.unsupported'
  | 'attachment.error'
  | 'attachment.downloadFile'
  | 'attachment.download'
  | 'projectSources.loadFailed'
  | 'projectSources.uploadFailed'
  | 'projectSources.downloadFailed'
  | 'projectSources.downloadProjectSourceFailed'
  | 'projectSources.removeFailed'
  | 'projectSources.uploadSummary'
  | 'projectSources.uploadSummaryPartial'
  | 'projectSources.removed'
  | 'projectSources.uploading'
  | 'projectSources.addSources'
  | 'projectSources.noActiveProject'
  | 'projectSources.noActiveProjectDesc'
  | 'projectSources.title'
  | 'projectSources.description'
  | 'projectSources.loading'
  | 'projectSources.emptyTitle'
  | 'projectSources.emptyDescription'
  | 'projectSources.download'
  | 'projectSources.remove'
  | 'projectSources.ready'
  | 'projectSources.unsupported'
  | 'projectSources.error'
  | 'projectSources.instructionsTitle'
  | 'projectSources.instructionsPlaceholder'
  | 'projectSources.instructionsSaved'
  | 'projectSources.saveFailed'
  | 'projectSources.saving'
  | 'projectSources.save'
  | 'settings.loadConnectorFailed'
  | 'settings.saveConnectorFailed'
  | 'settings.removeConnectorFailed'
  | 'settings.savePreferencesFailed'
  | 'settings.saveInstructionsFailed'
  | 'settings.changePasswordFailed'
  | 'settings.deleteAccountFailed'
  | 'settings.deleteConfirmationPlaceholder'
  | 'settings.siteUrlPlaceholder'
  | 'settings.apiKeyPlaceholder'
  | 'settings.secretKeyPlaceholder'
  | 'settings.aiModels'
  | 'settings.aiModelsTitle'
  | 'settings.aiModelsDesc'
  | 'settings.aiProvider'
  | 'settings.aiProviderDesc'
  | 'settings.aiApiKey'
  | 'settings.aiApiKeyPlaceholder'
  | 'settings.aiModel'
  | 'settings.aiModelPlaceholder'
  | 'settings.aiBaseUrl'
  | 'settings.aiBaseUrlPlaceholder'
  | 'settings.saveAiConfig'
  | 'settings.aiConfigSaved'
  | 'settings.saveAiConfigFailed'
  | 'settings.loadAiConfigFailed'
  | 'settings.aiOllamaNote'
  | 'weather.ariaLabel'
  | 'weather.feelsLike'
  | 'weather.humidity'
  | 'weather.wind'
  | 'webSources.ariaLabel'
  | 'webSources.title'
  | 'metabaseQuery.ariaLabel'
  | 'metabaseQuery.title'
  | 'stream.startingReply'
  | 'stream.organizingContext'
  | 'stream.writingReply'
  | 'stream.finishingText'
  | 'stream.usingTool'
  | 'stream.preparingTool'
  | 'stream.executingTool'
  | 'stream.toolResultReceived'
  | 'stream.finishing'
  | 'stream.flowError'
  | 'stream.processing'
  | 'tool.weather'
  | 'tool.dashboard'
  | 'tool.metabaseQuery'
  | 'tool.webSearch'
  | 'tool.webExtract'
  | 'tool.imageSearch'
  | 'tool.generic'
  | 'chat.deleteChatFailed';

type TranslationMap = Record<TranslationKey, string>;

const ptBR: TranslationMap = {
  'login.welcomeBack': 'Bem-vindo de volta',
  'login.createAccount': 'Criar uma conta',
  'login.loginContinue': 'Faça login para continuar suas conversas',
  'login.fillDetails': 'Preencha os dados para começar',
  'login.login': 'Entrar',
  'login.register': 'Criar conta',
  'login.username': 'Nome de usuário',
  'login.yourName': 'Seu nome',
  'login.email': 'Email',
  'login.password': 'Senha',
  'login.yourPassword': 'Sua senha',
  'login.minPassword': 'Mínimo 6 caracteres',
  'login.confirmPassword': 'Confirmar senha',
  'login.repeatPassword': 'Repita sua senha',
  'login.showPassword': 'Mostrar senha',
  'login.hidePassword': 'Ocultar senha',
  'login.invalidEmail': 'Por favor, insira um email válido.',
  'login.nameMin': 'Nome deve ter pelo menos 2 caracteres.',
  'login.passwordMin': 'A senha deve ter pelo menos 6 caracteres.',
  'login.passwordMismatch': 'As senhas não coincidem.',
  'login.unknownError': 'Ocorreu um erro. Tente novamente.',
  'login.emailPlaceholder': 'seu@email.com',
  'login.signingIn': 'Entrando...',
  'login.creatingAccount': 'Criando conta...',
  'strength.weak': 'Fraca',
  'strength.medium': 'Média',
  'strength.strong': 'Forte',
  'sidebar.newChat': 'Novo chat',
  'sidebar.newProject': 'Novo projeto',
  'sidebar.projectName': 'Nome do projeto',
  'sidebar.projectNameRequired': 'Nome obrigatório.',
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
  'sidebar.settings': 'Configurações',
  'sidebar.deleteProjectTitle': 'Excluir projeto?',
  'sidebar.deleteProjectBody':
    'Projeto {name} será removido com todas as fontes e chats vinculados. Tem certeza que deseja excluir? Essa ação não pode ser desfeita.',
  'sidebar.deletingProject': 'Excluindo...',
  'sidebar.today': 'Hoje',
  'sidebar.yesterday': 'Ontem',
  'sidebar.last7days': 'Últimos 7 dias',
  'sidebar.older': 'Mais antigos',
  'sidebar.createProjectFailed': 'Falha ao criar projeto.',
  'sidebar.removeProjectFailed': 'Falha ao remover projeto.',
  'sidebar.searchPlaceholder': 'Buscar mensagens...',
  'sidebar.searchNoResults': 'Nenhuma mensagem encontrada.',
  'sidebar.searchError': 'Erro ao buscar mensagens.',
  'sidebar.searchResultIn': 'em',
  'settings.title': 'Configurações',
  'settings.subtitle': 'Gerencie preferências, conta e conectores.',
  'settings.backToChat': 'Voltar para chat',
  'settings.general': 'Geral',
  'settings.instructions': 'Instruções',
  'settings.account': 'Conta',
  'settings.connectors': 'Conectores',
  'settings.loading': 'Carregando',
  'settings.loadingConnector': 'Buscando configuração do conector.',
  'settings.profile': 'Perfil',
  'settings.activeAccountInfo': 'Informações da conta ativa.',
  'settings.user': 'Usuário',
  'settings.email': 'Email',
  'settings.appearance': 'Aparencia e idioma',
  'settings.appearanceDesc': 'Ajuste tema e idioma da interface.',
  'settings.theme': 'Tema',
  'settings.language': 'Idioma da interface',
  'settings.themeSystem': 'Sistema',
  'settings.themeLight': 'Claro',
  'settings.themeDark': 'Escuro',
  'settings.languagePtBr': 'Português (Brasil)',
  'settings.languageEnUs': 'English (US)',
  'settings.savePreferences': 'Salvar preferências',
  'settings.saving': 'Salvando...',
  'settings.preferencesSaved': 'Preferências salvas.',
  'settings.instructionsTitle': 'Instruções pessoais',
  'settings.instructionsDesc': 'Defina como o assistente deve responder nas próximas conversas.',
  'settings.instructionsLabel': 'Instruções',
  'settings.instructionsPlaceholder':
    'Ex.: Responda em português, com objetividade, e destaque riscos antes de sugerir mudanças.',
  'settings.instructionsHint': 'Vale para respostas futuras. Histórico antigo não é reescrito.',
  'settings.saveInstructions': 'Salvar instruções',
  'settings.instructionsSaved': 'Instruções salvas.',
  'settings.accountSecurity': 'Segurança da conta',
  'settings.accountSecurityDesc': 'Troque sua senha sem sair da aplicação.',
  'settings.currentPassword': 'Senha atual',
  'settings.newPassword': 'Nova senha',
  'settings.confirmNewPassword': 'Confirmar nova senha',
  'settings.changePassword': 'Alterar senha',
  'settings.passwordChanged': 'Senha alterada.',
  'settings.deletePassword': 'Senha para confirmar',
  'settings.deleteConfirmation': 'Digite DELETE para confirmar',
  'settings.deleteConfirmationHint':
    'Conta, chats, projetos, fontes e conectores serão apagados permanentemente.',
  'settings.dangerZone': 'Zona de perigo',
  'settings.dangerZoneDesc': 'Exclusão de conta é irreversível.',
  'settings.deleteAccount': 'Excluir conta',
  'settings.deletingAccount': 'Excluindo conta...',
  'settings.connectorsTitle': 'Metabase',
  'settings.connectorsDesc':
    'Configure o site, a API key e a chave secreta de embed para acessar dashboards.',
  'settings.connected': 'Conectado',
  'settings.notConnected': 'Não conectado',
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
  'settings.tavilyTitle': 'Tavily Search',
  'settings.tavilyDesc': 'Habilite busca na web usando a API do Tavily.',
  'settings.tavilyApiKey': 'API Key',
  'settings.tavilyApiKeyPlaceholder': 'tvly-...',
  'settings.saveTavily': 'Salvar Tavily',
  'settings.tavilyConnected': 'Conectado',
  'settings.tavilyNotConnected': 'Não conectado',
  'chat.activeProject': 'Projeto ativo',
  'chat.noProject': 'Sem projeto',
  'chat.sourcesTab': 'Sources',
  'chat.loadingMessages': 'Carregando mensagens...',
  'chat.emptyGreeting': 'Como posso ajudar você hoje?',
  'chat.disclaimer': 'Logos pode produzir informações imprecisas sobre pessoas, lugares ou fatos.',
  'chat.preparingConversation': 'Preparando conversa',
  'chat.uploadingFiles': 'Enviando arquivos',
  'chat.updatingMessage': 'Atualizando mensagem',
  'chat.responseInterrupted': 'Resposta interrompida.',
  'chat.errorPrefix': 'Erro: {message}',
  'chat.errorGeneratingNewResponse': 'Erro ao gerar nova resposta.',
  'chat.analyzeAttachments': 'Analise os arquivos anexados.',
  'chat.sourcesConsulted': 'Fontes consultadas.',
  'chat.imageSourcesConsulted': 'Fontes consultadas na busca por imagem.',
  'chat.downloadAttachmentFailed': 'Erro ao baixar anexo.',
  'chat.startStreamingFailed': 'Erro ao iniciar streaming AG-UI.',
  'chatinput.fileBlocked': 'Tipo de arquivo bloqueado por segurança.',
  'chatinput.fileTypeNotAllowed': 'Tipo de arquivo não permitido: {extension}.',
  'chatinput.fileTooLarge': 'Arquivo excede 10 MB ({size}).',
  'chatinput.emptyFile': 'Arquivo vazio não é permitido.',
  'chatinput.fileLimitExceeded': 'Limite de {maxFiles} arquivos por mensagem excedido.',
  'chatinput.attachedFiles': 'Arquivos anexados',
  'chatinput.removeFile': 'Remover arquivo',
  'chatinput.addFiles': 'Adicionar arquivos',
  'chatinput.waitingResponse': 'Aguardando resposta...',
  'chatinput.typeMessage': 'Digite sua mensagem...',
  'chatinput.stopResponse': 'Parar resposta',
  'chatinput.sendMessage': 'Enviar mensagem',
  'chatinput.web': 'Web',
  'chatinput.webSearchOn': 'Desativar busca web',
  'chatinput.webSearchOff': 'Ativar busca web',
  'message.editActions': 'Ações da edição',
  'message.cancelEdit': 'Cancelar edição',
  'message.saveAndResend': 'Salvar e reenviar',
  'message.messageActions': 'Ações da mensagem',
  'message.editMessage': 'Editar mensagem',
  'message.edit': 'Editar',
  'message.copied': 'Copiado',
  'message.copyResponse': 'Copiar resposta',
  'message.copy': 'Copiar',
  'message.redoResponse': 'Refazer resposta',
  'message.redoing': 'Refazendo',
  'message.redo': 'Refazer',
  'attachment.attachedFiles': 'Arquivos anexados',
  'attachment.ready': 'Pronto',
  'attachment.unsupported': 'Não suportado',
  'attachment.error': 'Erro',
  'attachment.downloadFile': 'Baixar arquivo',
  'attachment.download': 'Baixar',
  'projectSources.loadFailed': 'Falha ao carregar fontes.',
  'projectSources.uploadFailed': 'Falha no upload.',
  'projectSources.downloadFailed': 'Falha ao baixar fonte.',
  'projectSources.downloadProjectSourceFailed': 'Erro ao baixar fonte do projeto.',
  'projectSources.removeFailed': 'Falha ao remover fonte.',
  'projectSources.uploadSummary': '{count} fonte(s) enviada(s).',
  'projectSources.uploadSummaryPartial': '{successCount} fonte(s) enviada(s), {failedCount} falharam.',
  'projectSources.removed': 'Fonte removida.',
  'projectSources.uploading': 'Enviando...',
  'projectSources.addSources': 'Adicionar fontes',
  'projectSources.noActiveProject': 'Sem projeto ativo',
  'projectSources.noActiveProjectDesc': 'Selecione ou crie um projeto para gerenciar fontes permanentes.',
  'projectSources.title': 'Sources',
  'projectSources.description': 'Arquivos daqui entram como contexto base em todos os chats deste projeto.',
  'projectSources.loading': 'Carregando fontes...',
  'projectSources.emptyTitle': 'Nenhuma fonte ainda',
  'projectSources.emptyDescription': 'Envie documentos, planilhas, PDFs ou imagens para virar contexto persistente.',
  'projectSources.download': 'Baixar',
  'projectSources.remove': 'Remover',
  'projectSources.ready': 'Pronto',
  'projectSources.unsupported': 'Não suportado',
  'projectSources.error': 'Erro',
  'projectSources.instructionsTitle': 'Instruções de uso',
  'projectSources.instructionsPlaceholder': 'Ex: Sempre cite o número da página ao referenciar documentos. Siga as regras do arquivo de políticas.',
  'projectSources.instructionsSaved': 'Instruções salvas.',
  'projectSources.saveFailed': 'Erro ao salvar instruções.',
  'projectSources.saving': 'Salvando…',
  'projectSources.save': 'Salvar',
  'settings.loadConnectorFailed': 'Falha ao carregar conector.',
  'settings.saveConnectorFailed': 'Falha ao salvar conector.',
  'settings.removeConnectorFailed': 'Falha ao remover conector.',
  'settings.savePreferencesFailed': 'Falha ao salvar preferências.',
  'settings.saveInstructionsFailed': 'Falha ao salvar instruções.',
  'settings.changePasswordFailed': 'Falha ao alterar senha.',
  'settings.deleteAccountFailed': 'Falha ao excluir conta.',
  'settings.deleteConfirmationPlaceholder': 'DELETE',
  'settings.siteUrlPlaceholder': 'http://localhost:3000',
  'settings.apiKeyPlaceholder': 'API key',
  'settings.secretKeyPlaceholder': 'Secret key',
  'settings.aiModels': 'Modelos',
  'settings.aiModelsTitle': 'Modelos e provedores de IA',
  'settings.aiModelsDesc': 'Escolha o provedor ativo e configure chave de API e modelo para cada um.',
  'settings.aiProvider': 'Provedor ativo',
  'settings.aiProviderDesc': 'O provedor selecionado será usado em todas as conversas.',
  'settings.aiApiKey': 'Chave de API',
  'settings.aiApiKeyPlaceholder': 'sk-...',
  'settings.aiModel': 'Modelo',
  'settings.aiModelPlaceholder': 'Ex: qwen/qwen3.5-9b',
  'settings.aiBaseUrl': 'URL base (opcional)',
  'settings.aiBaseUrlPlaceholder': 'http://127.0.0.1:11434/v1',
  'settings.saveAiConfig': 'Salvar configuração',
  'settings.aiConfigSaved': 'Configuração de IA salva.',
  'settings.saveAiConfigFailed': 'Falha ao salvar configuração de IA.',
  'settings.loadAiConfigFailed': 'Falha ao carregar configurações de IA.',
  'settings.aiOllamaNote': 'Ollama não precisa de chave de API (roda localmente).',
  'weather.ariaLabel': 'Clima em {location}',
  'weather.feelsLike': 'Sensacao',
  'weather.humidity': 'Umidade',
  'weather.wind': 'Ventos',
  'webSources.ariaLabel': 'Fontes web',
  'webSources.title': 'Fontes',
  'metabaseQuery.ariaLabel': 'Resultado da query',
  'metabaseQuery.title': 'Query Metabase',
  'stream.startingReply': 'Iniciando resposta',
  'stream.organizingContext': 'Organizando contexto',
  'stream.writingReply': 'Escrevendo resposta',
  'stream.finishingText': 'Concluindo texto',
  'stream.usingTool': 'Usando {tool}',
  'stream.preparingTool': 'Preparando {tool}',
  'stream.executingTool': 'Executando {tool}',
  'stream.toolResultReceived': 'Resultado recebido de {tool}',
  'stream.finishing': 'Finalizando',
  'stream.flowError': 'Erro no fluxo',
  'stream.processing': 'Processando',
  'tool.weather': 'clima',
  'tool.dashboard': 'dashboard',
  'tool.metabaseQuery': 'consulta Metabase',
  'tool.webSearch': 'busca web',
  'tool.webExtract': 'leitura de página',
  'tool.imageSearch': 'busca por imagem',
  'tool.generic': 'ferramenta',
  'chat.deleteChatFailed': 'Erro ao apagar chat: {message}',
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
  'login.emailPlaceholder': 'you@example.com',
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
  'sidebar.today': 'Today',
  'sidebar.yesterday': 'Yesterday',
  'sidebar.last7days': 'Last 7 days',
  'sidebar.older': 'Older',
  'sidebar.createProjectFailed': 'Failed to create project.',
  'sidebar.removeProjectFailed': 'Failed to remove project.',
  'sidebar.searchPlaceholder': 'Search messages...',
  'sidebar.searchNoResults': 'No messages found.',
  'sidebar.searchError': 'Error searching messages.',
  'sidebar.searchResultIn': 'in',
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
  'settings.tavilyTitle': 'Tavily Search',
  'settings.tavilyDesc': 'Enable web search using the Tavily API.',
  'settings.tavilyApiKey': 'API Key',
  'settings.tavilyApiKeyPlaceholder': 'tvly-...',
  'settings.saveTavily': 'Save Tavily',
  'settings.tavilyConnected': 'Connected',
  'settings.tavilyNotConnected': 'Not connected',
  'chat.activeProject': 'Active project',
  'chat.noProject': 'No project',
  'chat.sourcesTab': 'Sources',
  'chat.loadingMessages': 'Loading messages...',
  'chat.emptyGreeting': 'How can I help you today?',
  'chat.disclaimer': 'Logos can produce inaccurate information about people, places, or facts.',
  'chat.preparingConversation': 'Preparing conversation',
  'chat.uploadingFiles': 'Uploading files',
  'chat.updatingMessage': 'Updating message',
  'chat.responseInterrupted': 'Response interrupted.',
  'chat.errorPrefix': 'Error: {message}',
  'chat.errorGeneratingNewResponse': 'Error generating a new response.',
  'chat.analyzeAttachments': 'Analyze the attached files.',
  'chat.sourcesConsulted': 'Sources consulted.',
  'chat.imageSourcesConsulted': 'Sources consulted from image search.',
  'chat.downloadAttachmentFailed': 'Error downloading attachment.',
  'chat.startStreamingFailed': 'Error starting AG-UI streaming.',
  'chatinput.fileBlocked': 'File type blocked for security reasons.',
  'chatinput.fileTypeNotAllowed': 'File type not allowed: {extension}.',
  'chatinput.fileTooLarge': 'File exceeds 10 MB ({size}).',
  'chatinput.emptyFile': 'Empty file is not allowed.',
  'chatinput.fileLimitExceeded': 'Limit of {maxFiles} files per message exceeded.',
  'chatinput.attachedFiles': 'Attached files',
  'chatinput.removeFile': 'Remove file',
  'chatinput.addFiles': 'Add files',
  'chatinput.waitingResponse': 'Waiting for response...',
  'chatinput.typeMessage': 'Type your message...',
  'chatinput.stopResponse': 'Stop response',
  'chatinput.sendMessage': 'Send message',
  'chatinput.web': 'Web',
  'chatinput.webSearchOn': 'Disable web search',
  'chatinput.webSearchOff': 'Enable web search',
  'message.editActions': 'Edit actions',
  'message.cancelEdit': 'Cancel edit',
  'message.saveAndResend': 'Save and resend',
  'message.messageActions': 'Message actions',
  'message.editMessage': 'Edit message',
  'message.edit': 'Edit',
  'message.copied': 'Copied',
  'message.copyResponse': 'Copy response',
  'message.copy': 'Copy',
  'message.redoResponse': 'Redo response',
  'message.redoing': 'Redoing',
  'message.redo': 'Redo',
  'attachment.attachedFiles': 'Attached files',
  'attachment.ready': 'Ready',
  'attachment.unsupported': 'Unsupported',
  'attachment.error': 'Error',
  'attachment.downloadFile': 'Download file',
  'attachment.download': 'Download',
  'projectSources.loadFailed': 'Failed to load sources.',
  'projectSources.uploadFailed': 'Upload failed.',
  'projectSources.downloadFailed': 'Failed to download source.',
  'projectSources.downloadProjectSourceFailed': 'Error downloading project source.',
  'projectSources.removeFailed': 'Failed to remove source.',
  'projectSources.uploadSummary': '{count} source(s) uploaded.',
  'projectSources.uploadSummaryPartial': '{successCount} source(s) uploaded, {failedCount} failed.',
  'projectSources.removed': 'Source removed.',
  'projectSources.uploading': 'Uploading...',
  'projectSources.addSources': 'Add sources',
  'projectSources.noActiveProject': 'No active project',
  'projectSources.noActiveProjectDesc': 'Select or create a project to manage persistent sources.',
  'projectSources.title': 'Sources',
  'projectSources.description': 'Files here are used as base context in every chat in this project.',
  'projectSources.loading': 'Loading sources...',
  'projectSources.emptyTitle': 'No sources yet',
  'projectSources.emptyDescription': 'Upload documents, spreadsheets, PDFs, or images to become persistent context.',
  'projectSources.download': 'Download',
  'projectSources.remove': 'Remove',
  'projectSources.ready': 'Ready',
  'projectSources.unsupported': 'Unsupported',
  'projectSources.error': 'Error',
  'projectSources.instructionsTitle': 'Usage instructions',
  'projectSources.instructionsPlaceholder': 'E.g. Always cite the page number when referencing documents. Follow the rules in the policy file.',
  'projectSources.instructionsSaved': 'Instructions saved.',
  'projectSources.saveFailed': 'Failed to save instructions.',
  'projectSources.saving': 'Saving…',
  'projectSources.save': 'Save',
  'settings.loadConnectorFailed': 'Failed to load connector.',
  'settings.saveConnectorFailed': 'Failed to save connector.',
  'settings.removeConnectorFailed': 'Failed to remove connector.',
  'settings.savePreferencesFailed': 'Failed to save preferences.',
  'settings.saveInstructionsFailed': 'Failed to save instructions.',
  'settings.changePasswordFailed': 'Failed to change password.',
  'settings.deleteAccountFailed': 'Failed to delete account.',
  'settings.deleteConfirmationPlaceholder': 'DELETE',
  'settings.siteUrlPlaceholder': 'http://localhost:3000',
  'settings.apiKeyPlaceholder': 'API key',
  'settings.secretKeyPlaceholder': 'Secret key',
  'settings.aiModels': 'Models',
  'settings.aiModelsTitle': 'AI models and providers',
  'settings.aiModelsDesc': 'Choose the active provider and configure API key and model for each one.',
  'settings.aiProvider': 'Active provider',
  'settings.aiProviderDesc': 'The selected provider will be used in all conversations.',
  'settings.aiApiKey': 'API key',
  'settings.aiApiKeyPlaceholder': 'sk-...',
  'settings.aiModel': 'Model',
  'settings.aiModelPlaceholder': 'e.g. qwen/qwen3.5-9b',
  'settings.aiBaseUrl': 'Base URL (optional)',
  'settings.aiBaseUrlPlaceholder': 'http://127.0.0.1:11434/v1',
  'settings.saveAiConfig': 'Save configuration',
  'settings.aiConfigSaved': 'AI configuration saved.',
  'settings.saveAiConfigFailed': 'Failed to save AI configuration.',
  'settings.loadAiConfigFailed': 'Failed to load AI configurations.',
  'settings.aiOllamaNote': 'Ollama does not need an API key (runs locally).',
  'weather.ariaLabel': 'Weather in {location}',
  'weather.feelsLike': 'Feels like',
  'weather.humidity': 'Humidity',
  'weather.wind': 'Wind',
  'webSources.ariaLabel': 'Web sources',
  'webSources.title': 'Sources',
  'metabaseQuery.ariaLabel': 'Query result',
  'metabaseQuery.title': 'Metabase query',
  'stream.startingReply': 'Starting reply',
  'stream.organizingContext': 'Organizing context',
  'stream.writingReply': 'Writing reply',
  'stream.finishingText': 'Finishing text',
  'stream.usingTool': 'Using {tool}',
  'stream.preparingTool': 'Preparing {tool}',
  'stream.executingTool': 'Running {tool}',
  'stream.toolResultReceived': 'Received result from {tool}',
  'stream.finishing': 'Finishing',
  'stream.flowError': 'Flow error',
  'stream.processing': 'Processing',
  'tool.weather': 'weather',
  'tool.dashboard': 'dashboard',
  'tool.metabaseQuery': 'Metabase query',
  'tool.webSearch': 'web search',
  'tool.webExtract': 'page extract',
  'tool.imageSearch': 'image search',
  'tool.generic': 'tool',
  'chat.deleteChatFailed': 'Error deleting chat: {message}',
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
