# plan for logfile

Implement log file feature. 

If yaml configuration contains   
`logfile: true`

And  optionally   
`logpath: {directory path}`

Then create a log file recording the operations done during export.
The logfile has the name of format YYYYMMDD_hhmmss.md which is the date and time when export started.

The logfile is by default stored to current directory unless logpath specifies another.

The logfile is formatted as Markdown and has the following structure

# wordpress-export-to-markdown log
- date and time when run
- the configuration used
- blog host URL

## summary (example below)
```
159 normal posts found.
36 pages found.
1 custom "elementor_library" posts found.
8 custom "popup_theme" posts found.
2 custom "popup" posts found.
664 attached images found.
594 images scraped from post body content.
```

## post list
destination directory

list of each exported post one per line containing the destination file name

## pages list
destination directory

list of each exported page one per line containing the destination file name

## images list
destination directories

list of each exported image one per line containing the destination file name

## errors
list of each error encountered

Total execution time