'use client';

import { useState, useEffect, useCallback } from 'react';
import type { Article } from '@/types';
import { cleanEditorialText } from '@/utils/tdfIntelligence';

export interface UserFolder {
  id: string;
  name: string;
  keywords: string[];
  articleIds: string[];
}

const STORAGE_KEY = 'wikiapp_tdf_user_folders_v1';

const DEFAULT_FOLDERS: UserFolder[] = [
  {
    id: 'folder-mi-barrio',
    name: 'Mi barrio',
    keywords: ['barrio', 'calle', 'agua', 'luz', 'dpe', 'cloaca', 'pavimento', 'vecinos'],
    articleIds: [],
  },
  {
    id: 'folder-trabajo',
    name: 'Trabajo',
    keywords: ['empleo', 'paritaria', 'salario', 'gremio', 'sindicato', 'fábrica', 'industria', 'concurso'],
    articleIds: [],
  },
  {
    id: 'folder-seguridad',
    name: 'Seguridad',
    keywords: ['policía', 'policia', 'robo', 'estafa', 'bomberos', 'defensa civil', 'accidente', 'prevención'],
    articleIds: [],
  },
];

export function useUserFolders() {
  const [folders, setFolders] = useState<UserFolder[]>(DEFAULT_FOLDERS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setFolders(parsed);
        }
      }
    } catch {
      // keep defaults
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(folders));
    } catch {
      // ignore
    }
  }, [folders, loaded]);

  const createFolder = useCallback((name: string, rawKeywords: string = '') => {
    const cleanName = name.trim();
    if (!cleanName) return null;
    const keywords = rawKeywords
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter((k) => k.length > 1);
    const newFolder: UserFolder = {
      id: `folder-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      keywords,
      articleIds: [],
    };
    setFolders((prev) => [...prev, newFolder]);
    return newFolder;
  }, []);

  const deleteFolder = useCallback((folderId: string) => {
    setFolders((prev) => prev.filter((f) => f.id !== folderId));
  }, []);

  const toggleArticleInFolder = useCallback((folderId: string, articleId: string) => {
    setFolders((prev) =>
      prev.map((f) => {
        if (f.id !== folderId) return f;
        const exists = f.articleIds.includes(articleId);
        return {
          ...f,
          articleIds: exists
            ? f.articleIds.filter((id) => id !== articleId)
            : [articleId, ...f.articleIds],
        };
      })
    );
  }, []);

  const articleMatchesFolder = useCallback((folder: UserFolder, article: Article): boolean => {
    if (folder.articleIds.includes(article.id)) return true;
    if (folder.keywords.length === 0) return false;
    const hay = cleanEditorialText(`${article.title} ${article.description || ''}`).toLowerCase();
    return folder.keywords.some((kw) => hay.includes(kw));
  }, []);

  const getFoldersForArticle = useCallback(
    (articleId: string): string[] =>
      folders.filter((f) => f.articleIds.includes(articleId)).map((f) => f.id),
    [folders]
  );

  return {
    folders,
    createFolder,
    deleteFolder,
    toggleArticleInFolder,
    articleMatchesFolder,
    getFoldersForArticle,
  };
}
