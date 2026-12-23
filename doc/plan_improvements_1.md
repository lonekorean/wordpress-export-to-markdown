# plan for log file improvements

## logfile format

### posts and pages lists
When generating the post and pages list, start the lists with the parent directory path, then list only the file names under the parent one per line with a preceding sequnce number in parenthesis. Example

```
## Post list
D:\OneDrive\Documents\0DOC\Webbipalvelin\2026\sukellus\posts    
- (1) 2015-04-09-2015-punaisen-meren-reissu-alkanut.md
- (2) 2006-11-04-ensimmainen-sukelluskamera.md
- (3) 2007-08-09-ensimmainen-sukelluskeikka-hinkilla.md
```

### Images list
When generating the images list, group the list by parent directories. Start the lists for each directory with the parent directory path, then list only the file names under the parent one per line. Print image file rows in the format   
`- {number}` {image file name} at "{first page or post md file linking it}" [optionally count of references in other files]
Example
```
## Images list
`D:\OneDrive\Documents\0DOC\Webbipalvelin\2026\sukellus\posts\images`    
- (1) `PA290313.jpg` at "2006-11-04-ensimmainen-sukelluskamera.md" and 2 others
- (2) `IMG_1327.jpg` at "2007-07-30-hid-sukellusvalaisin.md"
- (3) `P1010351.jpg` at "2007-07-30-hid-sukellusvalaisin.md"
```

### Categories list
Create a list of categories found, one per line with the count of usage.

### Tags list
Create a list of tags found, one per line with the count of usage.

### External URLs list
Create a list of site external link URLs found, one per line with the count of usage.
Example:
```
- https://www.youtube.com/watch?v=v1tgsr9DB48, uses: 1 
```

### Errors list
When listing image getting errors, print also the md document which was requiring the image. Print 404 error with a shorter note and the failed URL.
Example
```
- image p1345079616-10.jpg at posts/2012-12-31-truk-lagoon.md, fail-404 from "http://photos.leiman.fi/img/s8/v82/p1345079616-10.jpg"
```

### Execution time
Use level 2 heading before printing the execution time. Print time in seconds if less than minute, or if more than minute then minutes and seconds.